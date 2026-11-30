# Arquivo da Congregação

Aplicativo desktop para organizar e consultar os arquivos da congregação. O módulo **Contas** reúne os documentos de cada mês e das auditorias e ajuda a acompanhar o fechamento mensal.

![Interface do Arquivo da Congregação](./demo/banner.png)

<!-- Badge Start -->
<div align="center">
  <img alt="Mantine" src="https://img.shields.io/badge/Mantine-v9.8.0-339AF0?logo=mantine&logoColor=339AF0">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-%3E%3D24.18.0-44883E?logo=nodedotjs&logoColor=44883E">
  <img alt="Electron" src="https://img.shields.io/badge/Electron-v45.3.2-E73D2F?logo=electron&logoColor=E73D2F">
  <img alt="Electron Builder" src="https://img.shields.io/badge/Electron%20Builder-v26.18.0-blue?logo=electronbuilder&logoColor=blue">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-v5.9.3-blue?logo=typescript&logoColor=blue">
  <img alt="React" src="https://img.shields.io/badge/React-v19.3.1-61DAFB?logo=react&logoColor=61DAFB">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-v8.3.8-9135FF?logo=vite&logoColor=9135FF">
</div>
<!-- Badge End -->

## Instalar e começar

No Windows, baixe e execute o instalador `organizador-de-arquivo-*-windows-*.exe` na página de [versões do projeto](https://github.com/saulotarsobc/organizador-de-arquivo/releases).

1. Abra o aplicativo e entre em **Contas**.
2. Clique em **Selecionar pasta de contas** e escolha a pasta que contém os anos de serviço. Ela pode estar no computador ou em uma pasta do Google Drive acessível pelo sistema.
3. Escolha o ano de serviço e, em seguida, o mês ou a auditoria.

O aplicativo usa a estrutura de pastas existente. As pastas de ano seguem o padrão `Ano de Serviço - AAAA`, as de mês seguem `AAAA-MM` e as de auditoria começam com `Auditoria`. O ano de serviço começa em setembro e leva o nome do ano em que termina.

```text
Contas/
└── Ano de Serviço - 2026/
    ├── 2025-09/
    ├── 2025-10/
    ├── 2026-08/
    └── Auditoria - Março/
```

## O que dá para fazer em Contas

- Consultar documentos por ano de serviço, mês ou auditoria. PDFs e imagens compatíveis têm prévia no aplicativo.
- Importar arquivos pelo seletor ou arrastando-os para o período aberto. A importação copia os arquivos para a pasta de destino e preserva os originais.
- Revisar e padronizar os nomes dos documentos mensais antes de aplicar as alterações. A aplicação das renomeações está disponível no Windows.
- Criar modelos de checklist, vinculá-los aos meses e acompanhar os itens pendentes, conferidos ou não aplicáveis.

## Desenvolvimento

O aplicativo usa Electron, React, TypeScript, Vite e Mantine. Use Node.js 24.18.0 ou superior e npm.

Depois de atualizar as dependências ou o requisito de Node.js, rode `npm run update-readme` para regenerar os badges de versão.

```bash
git clone https://github.com/saulotarsobc/organizador-de-arquivo.git
cd organizador-de-arquivo
npm ci
npm run dev
```

Para verificar mudanças:

```bash
npm test
npm run lint
npm run build
```

`npm run dist` gera o pacote para a plataforma atual em `out/`. O instalador do Windows usa NSIS. A configuração `electron-builder.json` é gerada a partir dos metadados do projeto e não deve ser editada diretamente.

## Atualizações e publicações

O aplicativo instalado verifica novas versões no GitHub ao iniciar, baixa a atualização em segundo plano e avisa quando ela está pronta para instalar.

Para publicar, use PowerShell 7 com Git, Node.js, npm e GitHub CLI. Autentique-se com `gh auth login` ou forneça `GH_TOKEN` no ambiente ou em um arquivo local baseado em [electron-builder.env.example](electron-builder.env.example).

```powershell
npm run release:notes   # Mostra o changelog
npm run release:dry     # Simula o fluxo sem publicar
npm run release         # Publica a versão que está em package.json
```

O fluxo de publicação verifica os tipos e o lint, cria a tag e a versão no GitHub, publica o instalador e confere se o manifesto de atualização pode ser baixado sem autenticação. Para incrementar a versão e publicar de uma vez, use `pwsh ./scripts/release.ps1 -Bump patch`.

## Contribuição

- [Como contribuir](CONTRIBUTING.md)
- [Código de conduta](CODE_OF_CONDUCT.md)
- [Política de segurança](SECURITY.md)
- [Licença MIT](LICENSE)
