# Oficina Aberta

Aplicação full stack de inscrição em oficinas de cerâmica, aquarela e encadernação, com pagamento via Pix simulado.

[Execução local](#execução-local) · [Documentação da API](#api) · [Uso de IA](#desenvolvimento-e-uso-de-ia)

## Objetivo

Demonstrar o fluxo de uma inscrição, da escolha da oficina à consulta do pagamento em uma conta autenticada. O projeto foi desenvolvido para o desafio técnico da Juntos Se Faz. As operações de pagamento usam o **sandbox da Juntos Se Faz**, com dados fictícios e sem movimentação de dinheiro.

## Funcionalidades

- Catálogo de oficinas com descrição, data e preço, em uma interface responsiva.
- Cadastro, login e logout. A sessão é armazenada no PostgreSQL.
- Formulário de inscrição que gera um Pix simulado, exibe o valor e o código e informa erros.
- Consulta de pagamento por ID e simulação dos resultados de aprovação e recusa.
- Histórico individual e paginado, com opção de reabrir um pagamento pendente.

## Tecnologias

- Node.js 24 e Express 5 na API.
- PostgreSQL 17, driver `pg` e migrations com `node-pg-migrate`.
- HTML, CSS e JavaScript no frontend, servido pelo Express.
- Sessões armazenadas no PostgreSQL e senhas protegidas com `scrypt`.
- Docker Compose para subir a aplicação e o banco.

## Execução local

Você precisa de Git e Docker com Compose. O Node.js 24 no host é necessário para executar a API pelo npm e rodar a suíte de testes.

### 1. Prepare as variáveis de ambiente

No Windows, use o PowerShell na raiz do projeto:

```powershell
git clone https://github.com/vitor-ag/oficina-aberta.git
cd oficina-aberta
Copy-Item .env.example .env
```

Em sistemas com Bash, use `cp .env.example .env` para criar a cópia.

Preencha no `.env` uma senha local para `POSTGRES_PASSWORD`, um valor aleatório para `SESSION_SECRET` e o token de staging para `JUNTOS_SE_FAZ_TOKEN`. O token pode ser obtido na [conta do gateway](https://www.juntosefaz.com.br/gateway/conta?tab=cadastro). Cole apenas o valor do token.

Com o Node.js 24 instalado no host, você pode gerar o segredo da sessão assim:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copie o valor gerado para `SESSION_SECRET`. Guarde as credenciais no `.env`, que é ignorado pelo Git. A senha do PostgreSQL inicializa o banco na primeira criação do volume.

| Variável | Uso | Valor de exemplo |
| --- | --- | --- |
| `PORT` | Porta do Express quando executado no host | `3000` |
| `DOCKER_APP_PORT` | Porta que o Compose publica no host | `3001` |
| `POSTGRES_HOST` e `POSTGRES_PORT` | Endereço do banco para o Express e os testes no host | `127.0.0.1` e `5433` |
| `POSTGRES_DB` e `POSTGRES_USER` | Nome e usuário do PostgreSQL | `oficina_aberta` e `oficina` |
| `POSTGRES_PASSWORD` | Senha do PostgreSQL local | Preencha no `.env` |
| `SESSION_SECRET` | Segredo usado para assinar o cookie de sessão | Preencha no `.env` |
| `JUNTOS_SE_FAZ_TOKEN` | Token Bearer do ambiente de staging | Preencha no `.env` |
| `TRUST_PROXY` | Configuração do Express para um proxy reverso confiável | `0` no ambiente local |

O arquivo [`.env.example`](.env.example) contém os nomes e os valores de exemplo para configurar o ambiente.

### 2. Suba a API e o banco com Docker Compose

```sh
docker compose up -d --build --wait
docker compose ps
```

O Compose aplica as migrations e carrega as oficinas de demonstração na primeira execução. Abra [localhost:3001](http://localhost:3001/). O [endpoint de prontidão](http://localhost:3001/api/ready) deve retornar `{"status":"ready"}`.

Se preferir executar o Express diretamente no host, suba apenas o PostgreSQL:

```sh
docker compose up -d --wait db
npm ci
npm run db:migrate
npm run dev
```

Nesse modo, abra [localhost:3000](http://localhost:3000/). No PowerShell, use `npm.cmd` se a política de execução do Windows bloquear o comando `npm`.

### 3. Teste o fluxo pelo navegador

1. Crie uma conta com um e-mail fictício e uma senha de 15 a 128 caracteres.
2. Escolha uma oficina e clique em **Gerar Pix simulado**. A tela deve mostrar o valor, o código de teste e o status pendente.
3. Clique em **Simular aprovação**. O status deve mudar para aprovado. Gere outro Pix para testar a recusa.
4. Saia, entre novamente e abra **Ver pagamento** em um item do histórico.
5. Entre com outra conta. Ela deve começar com um histórico vazio.

## Integração com o gateway

1. O navegador envia o ID da oficina. O servidor busca seu preço no PostgreSQL e converte os centavos para reais ao montar a requisição `POST /payments` do gateway.
2. A API envia o token de staging como Bearer e usa o UUID local como referência. Antes de gravar o Pix, verifica se a resposta veio do staging e está marcada como simulada.
3. Para simular aprovação ou recusa, o backend chama `POST /payments/:id/approve` ou `POST /payments/:id/decline` no gateway. Somente um pagamento pendente pode ter seu status final gravado.
4. O sandbox devolve respostas demonstrativas e não guarda transações. A consulta e o histórico da Oficina Aberta usam o PostgreSQL para recuperar o último status confirmado. As rotas de pagamentos exigem sessão e filtram os registros pelo dono.

[Documentação do sandbox da Juntos Se Faz](https://www.juntosefaz.com.br/gateway/docs)

## Validação e segurança

- A API valida os dados recebidos e usa consultas parametrizadas no PostgreSQL.
- O valor do Pix vem do preço cadastrado no servidor. O pagamento registra o valor em centavos para preservar o preço no momento da cobrança.
- As senhas são protegidas com `scrypt` e um salt aleatório. Cadastro e login têm limite de tentativas por IP.
- O cookie de sessão usa `HttpOnly` e `SameSite=Lax`. O servidor troca o identificador da sessão ao autenticar e invalida a sessão no logout.
- O token do gateway fica no backend. Erros de integração são tratados na API e apresentados na interface.

## API

O [contrato OpenAPI](docs/openapi.yaml) documenta os corpos JSON, as respostas e o cookie de sessão. Os endpoints de catálogo e de saúde são públicos.

| Método e caminho | Uso |
| --- | --- |
| `GET /api/health` e `GET /api/ready` | Verificar a API e sua conexão com o PostgreSQL |
| `GET /api/workshops` | Listar as oficinas |
| `POST /api/auth/register` e `POST /api/auth/login` | Criar uma conta ou iniciar sessão |
| `GET /api/auth/me` e `POST /api/auth/logout` | Consultar ou encerrar a sessão |
| `POST /api/payments` e `GET /api/payments` | Criar um Pix ou listar o histórico da conta |
| `GET /api/payments/:paymentId` | Consultar um pagamento da conta |
| `POST /api/payments/:paymentId/simulate` | Simular aprovação ou recusa de um Pix pendente |

## Testes automatizados

Com o Node.js 24 no host, o `.env` configurado e o PostgreSQL local rodando:

```sh
docker compose up -d --wait db
npm ci
npm test
```

A suíte usa o runner nativo do Node.js. Ela aplica as migrations em um banco temporário no PostgreSQL local, sobe a API em uma porta livre e substitui as chamadas externas ao gateway por respostas de teste. Cobre cadastro, sessão, isolamento entre contas, criação e simulação do Pix, erro do gateway e paginação do histórico.

Os testes usam as credenciais locais do PostgreSQL. O usuário do banco precisa ter permissão para criar bancos, como na configuração do Docker Compose. A suíte remove o banco temporário ao terminar e preserva os dados da aplicação.

## Desenvolvimento e uso de IA

Implementei o projeto em etapas, adaptei o código e a interface ao meu estilo e organizei os commits para registrar a evolução. Usei IA como apoio em partes da implementação e pedi ajuda para revisar o código e verificar os fluxos. Depois, revisei as alterações e os resultados para decidir o que incorporar ao projeto.
