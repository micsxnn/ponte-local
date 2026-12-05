# Avisos de terceiros (third-party notices)

O código do `ponte-local` é autoral (`agent.js`, `ponte-store.ts`, rotas do
relay, `ponte.py`, painel, docs). O **AppImage** do app desktop empacota
runtimes e bibliotecas de terceiros para rodar sem instalação; as licenças
abaixo se aplicam a eles e às dependências opcionais de cada componente.

## Relay (servidor Next.js)

O relay é construído sobre o esqueleto do `create-next-app` (Next.js +
React + TypeScript). Dependências típicas e suas licenças:

| Projeto | Uso | Licença |
| ------- | --- | ------- |
| [Next.js](https://github.com/vercel/next.js) | framework do relay e do painel | MIT |
| [React / React DOM](https://github.com/facebook/react) | painel de status | MIT |
| [lucide-react](https://github.com/lucide-icons/lucide) | ícones do painel (dependência npm declarada) | ISC |
| [TypeScript](https://github.com/microsoft/TypeScript) | tipagem em tempo de desenvolvimento | Apache-2.0 |

## App desktop (`app/`)

O app é escrito em Python + PyGObject e usa GTK4/libadwaita. O AppImage leva
o Python, as bibliotecas GTK e um runtime Node portátil.

| Projeto | Uso | Licença |
| ------- | --- | ------- |
| [GTK](https://gitlab.gnome.org/GNOME/gtk) | widgets nativos | LGPL-2.1+ |
| [libadwaita](https://gitlab.gnome.org/GNOME/libadwaita) | widgets/estilo Adwaita | LGPL-2.1+ |
| [PyGObject](https://gitlab.gnome.org/GNOME/pygobject) | bindings Python/GTK | LGPL-2.1+ |
| [Python](https://github.com/python/cpython) | runtime do app | PSF License |
| [PyInstaller](https://github.com/pyinstaller/pyinstaller) | empacotamento | GPL-2.0+ com exceção do bootloader |
| [Node.js](https://github.com/nodejs/node) | runtime do agente embutido | MIT |
| [SF Symbols](https://developer.apple.com/sf-symbols/) | ícones da interface, via [sfsymbols-svg](https://github.com/brendanballon/sfsymbols-svg) | © Apple; licença do SF Symbols |

Os SVGs de ícones usados estão em `app/resources/icons/` e a origem está
documentada no `README.md` dessa pasta.

## Agente (`agente/agent.js`)

**Zero dependências.** O arquivo roda apenas com a API padrão do Node.js.

| Projeto | Uso | Licença |
| ------- | --- | ------- |
| [Node.js](https://github.com/nodejs/node) | runtime | MIT (com uso de libs de terceiros listadas em `LICENSE` do Node) |

## Operador (`operador/ponte.py`)

**Zero dependências além da biblioteca padrão.**

| Projeto | Uso | Licença |
| ------- | --- | ------- |
| [Python](https://github.com/python/cpython) | runtime da CLI | PSF License |

## Como gerar a lista completa do relay

Como o relay vive no *seu* servidor (você o cria com `create-next-app`),
a lista exata de dependências é a do seu `package.json`. Para auditoria:

```bash
cd ponte-relay
npx license-checker --summary
```

Este arquivo segue o espírito do aviso de terceiros da seção 4.4 da
licença MIT (retenção de aviso de copyright e permissão em
redistribuições): os avisos acima são retidos para cada projeto citado.
