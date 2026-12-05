#!/usr/bin/env bash
# Build do AppImage nativo (GTK4 + libadwaita) com Python/PyInstaller.
# Uso: ./build-appimage.sh
set -euo pipefail

cd "$(dirname "$0")"

VERSION="$(python3 -c "import sys; sys.path.insert(0,'.'); from ponte_local.version import APP_VERSION; print(APP_VERSION)")"
NODE_VERSION="${NODE_VERSION:-v24.23.0}"
PYI="${PYINSTALLER:-.build-venv/bin/pyinstaller}"
APPDIR="dist/AppDir"
APPIMAGE="dist/Ponte-Local-${VERSION}.AppImage"

echo "› Ponte Local app ${VERSION}"
mkdir -p resources .build dist

# agent.js que vai dentro do pacote (o app também copia para ~/ponte-agent)
cp ../agente/agent.js resources/agent.js

# Node portátil (para não depender de Node no PC do usuário)
if [ ! -x resources/node ]; then
  echo "› baixando Node ${NODE_VERSION}..."
  NODE_DIR=".build/node-${NODE_VERSION}-linux-x64"
  if [ ! -d "$NODE_DIR" ]; then
    curl -fL --retry 3 \
      "https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-x64.tar.xz" \
      -o .build/node.tar.xz
    tar -xJf .build/node.tar.xz -C .build
  fi
  cp "$NODE_DIR/bin/node" resources/node
  chmod +x resources/node
fi

if [ ! -x "$PYI" ]; then
  echo "› criando venv de build (PyInstaller)..."
  python3 -m venv --system-site-packages .build-venv
  .build-venv/bin/pip install --upgrade pip >/dev/null
  .build-venv/bin/pip install pyinstaller >/dev/null
  PYI=".build-venv/bin/pyinstaller"
fi

echo "› PyInstaller..."
rm -rf dist/ponte-local-app
"$PYI" --noconfirm --clean --onedir --windowed \
  --name ponte-local-app \
  --distpath dist \
  --workpath .build/pyinstaller \
  --specpath .build/spec \
  --add-data "$(pwd)/resources:resources" \
  app.py

INTERNAL="dist/ponte-local-app/_internal"
echo "› enxugando o bundle..."
rm -rf "$INTERNAL/share/icons" "$INTERNAL/share/locale" || true
rm -f "$INTERNAL"/libgtk-3.so.* "$INTERNAL"/libgdk-3.so.* || true
rm -f "$INTERNAL"/gi_typelibs/Gtk-3.0.typelib \
      "$INTERNAL"/gi_typelibs/Gdk-3.0.typelib \
      "$INTERNAL"/gi_typelibs/GdkX11-3.0.typelib \
      "$INTERNAL"/gi_typelibs/GdkWayland-3.0.typelib || true

echo "› montando AppDir..."
rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin"
cp -a dist/ponte-local-app/. "$APPDIR/usr/bin/"
cp resources/icon.png "$APPDIR/ponte-local-app.png"
chmod +x "$APPDIR/usr/bin/ponte-local-app"

cat > "$APPDIR/AppRun" <<'APPRUN'
#!/bin/sh
HERE="$(dirname "$(readlink -f "$0")")"
export PATH="$HERE/usr/bin:$PATH"
export LD_LIBRARY_PATH="$HERE/usr/bin/_internal:${LD_LIBRARY_PATH:-}"
export XDG_DATA_DIRS="$HERE/usr/share:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
export GSETTINGS_SCHEMA_DIR="$HERE/usr/bin/_internal/share/glib-2.0/schemas:${GSETTINGS_SCHEMA_DIR:-}"
export GI_TYPELIB_PATH="$HERE/usr/bin/_internal/gi_typelibs:${GI_TYPELIB_PATH:-}"
exec "$HERE/usr/bin/ponte-local-app" "$@"
APPRUN
chmod +x "$APPDIR/AppRun"

cat > "$APPDIR/ponte-local-app.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=Ponte Local
Comment=Sua IA opera seu PC pelo chat
Exec=ponte-local-app
Icon=ponte-local-app
Terminal=false
Categories=Utility;
StartupWMClass=com.micsxnn.PonteLocal
DESKTOP

if [ ! -x .build/appimagetool ]; then
  echo "› baixando appimagetool..."
  curl -fL --retry 3 \
    "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-x86_64.AppImage" \
    -o .build/appimagetool
  chmod +x .build/appimagetool
fi

echo "› gerando ${APPIMAGE}..."
rm -f "$APPIMAGE"
ARCH=x86_64 .build/appimagetool --no-appstream "$APPDIR" "$APPIMAGE"

echo "› gerando latest-linux.yml..."
python3 - "$APPIMAGE" <<'PY'
import base64, hashlib, sys, time
from pathlib import Path
image = Path(sys.argv[1])
data = image.read_bytes()
sha = base64.b64encode(hashlib.sha512(data).digest()).decode("ascii")
date = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())
version = image.name.split("-")[-1].removesuffix(".AppImage")
Path("dist/latest-linux.yml").write_text(
    f"version: {version}\n"
    f"files:\n"
    f"  - url: {image.name}\n"
    f"    sha512: {sha}\n"
    f"    size: {len(data)}\n"
    f"path: {image.name}\n"
    f"sha512: {sha}\n"
    f"releaseDate: '{date}'\n",
    encoding="utf-8",
)
print("sha512", sha)
print("bytes", len(data))
PY

echo ""
echo "  AppImage : $APPIMAGE"
echo "  Feed     : dist/latest-linux.yml"
du -h "$APPIMAGE"
