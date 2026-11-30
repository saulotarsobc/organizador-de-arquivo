# Como contribuir

Obrigado por ajudar a melhorar o Arquivo da Congregação. Siga o [Código de conduta](CODE_OF_CONDUCT.md) nas discussões do projeto.

1. Confira se já existe uma issue ou pull request sobre o assunto. Para mudanças maiores, abra uma issue para discutir a proposta.
2. Crie um fork e uma branch para a mudança. Use Node.js 24.18.0 ou superior, instale as dependências com `npm ci` e inicie o aplicativo com `npm run dev`.
3. Mantenha a mudança focada e atualize a documentação se ela alterar o uso ou a configuração do aplicativo.
4. Antes de abrir o pull request, rode `npm test`, `npm run lint` e `npm run build`. Verifique a formatação dos arquivos alterados com `npx prettier --check` seguido dos caminhos desses arquivos.
5. Descreva no pull request o que mudou e como você verificou a mudança. Se a interface mudou, inclua capturas de tela sem dados reais.

Use mensagens de commit curtas e descritivas, como `fix: corrige o aviso de atualização` ou `docs: explica a estrutura das pastas de contas`.

Relate suspeitas de vulnerabilidade em particular conforme a [Política de segurança](SECURITY.md).
