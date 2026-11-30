# Quarteto Pizzas
Site: `/`  |  Painel: `/admin.html`
Rodar local: `npm install` e `npm run dev` (precisa do arquivo .env, veja .env.example)

## Hospedar no Render

1. Crie um banco MongoDB no MongoDB Atlas e copie a URI de conexão (`MONGODB_URI`).
2. No Render, escolha **New > Blueprint** e conecte este repositório. O arquivo `render.yaml` na raiz configura o serviço web.
3. Configure `MONGODB_URI`, `JWT_SECRET`, `ADMIN_USER` e `ADMIN_PASS` nas variáveis do serviço. Use uma chave aleatória forte para `JWT_SECRET` e uma senha exclusiva para o painel.
4. Faça o deploy. O site ficará disponível na URL do serviço; o painel fica em `/admin.html`.

O serviço está configurado no plano gratuito do Render, que pode entrar em suspensão após períodos sem acesso. O MongoDB Atlas precisa aceitar conexões do serviço Render; restrinja o acesso conforme as opções de rede e usuários do Atlas.
