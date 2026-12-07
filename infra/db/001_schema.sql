CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS restaurantes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text,
  slug text UNIQUE,
  ativo boolean DEFAULT true,
  link_cardapio text,
  obs text,
  criado_em timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid REFERENCES restaurantes(id) ON DELETE CASCADE,
  nome text,
  email text,
  role text DEFAULT 'admin',
  ativo boolean DEFAULT true,
  senha text,
  criado_em timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS usuarios_email_idx ON usuarios (lower(email));
CREATE INDEX IF NOT EXISTS usuarios_rest_idx ON usuarios (restaurante_id);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_em timestamptz DEFAULT now(),
  expira_em timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS pagamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid REFERENCES restaurantes(id) ON DELETE CASCADE,
  plano text,
  status_pgto text,
  vencimento date,
  valor numeric,
  obs text,
  criado_em timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pagamentos_rest_idx ON pagamentos (restaurante_id);

CREATE TABLE IF NOT EXISTS categorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid REFERENCES restaurantes(id) ON DELETE CASCADE,
  nome text,
  ativo boolean DEFAULT true,
  ordem int DEFAULT 0
);

CREATE TABLE IF NOT EXISTS produtos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid REFERENCES restaurantes(id) ON DELETE CASCADE,
  nome text,
  preco numeric,
  descricao text,
  imagem text,
  categoria_nome text,
  ativo boolean DEFAULT true,
  ordem int DEFAULT 0,
  complementos jsonb DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS complementos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid REFERENCES restaurantes(id) ON DELETE CASCADE,
  titulo text,
  nome text,
  tipo text DEFAULT 'check',
  opcoes jsonb DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS configuracoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid UNIQUE REFERENCES restaurantes(id) ON DELETE CASCADE,
  nome_marca text,
  nome_unidade text,
  cidade text,
  logo text,
  capa text,
  valor_minimo numeric,
  delivery_minimo numeric,
  taxa_entrega numeric,
  pausada boolean DEFAULT false,
  dados_extras jsonb DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS taxas_entrega (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid UNIQUE REFERENCES restaurantes(id) ON DELETE CASCADE,
  dados jsonb DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS horarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid UNIQUE REFERENCES restaurantes(id) ON DELETE CASCADE,
  dados jsonb DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS integracoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid UNIQUE REFERENCES restaurantes(id) ON DELETE CASCADE,
  dados jsonb DEFAULT '{}'::jsonb,
  atualizado_em timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fidelidade_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid UNIQUE REFERENCES restaurantes(id) ON DELETE CASCADE,
  ativo boolean DEFAULT false,
  reais_por_ponto numeric,
  pontos_por_real numeric,
  desconto_ativo boolean DEFAULT false,
  pontos_desc numeric,
  reais_desc numeric,
  produto_ativo boolean DEFAULT false,
  resgates jsonb DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS fidelidade_clientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid REFERENCES restaurantes(id) ON DELETE CASCADE,
  telefone text,
  nome text,
  pontos numeric DEFAULT 0,
  UNIQUE (restaurante_id, telefone)
);

CREATE TABLE IF NOT EXISTS whatsapp_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid UNIQUE REFERENCES restaurantes(id) ON DELETE CASCADE,
  numero_restaurante text,
  dados jsonb DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS abertura_manual (
  restaurante_id uuid PRIMARY KEY REFERENCES restaurantes(id) ON DELETE CASCADE,
  aberta boolean NOT NULL DEFAULT false,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id uuid REFERENCES restaurantes(id) ON DELETE CASCADE,
  codigo text,
  tipo text,
  valor numeric,
  desconto numeric,
  ativo boolean DEFAULT true,
  uso_maximo int,
  uso_atual int DEFAULT 0
);

CREATE TABLE IF NOT EXISTS cupons_zira (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text UNIQUE,
  desconto numeric DEFAULT 0,
  preco_display numeric DEFAULT 0,
  link_kiwify text DEFAULT '',
  descricao text DEFAULT '',
  plano text DEFAULT 'mensal',
  ativo boolean DEFAULT true,
  usos int DEFAULT 0,
  criado_em timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pedidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text,
  restaurante_id uuid REFERENCES restaurantes(id) ON DELETE CASCADE,
  cliente text,
  telefone text,
  tipo text,
  endereco text,
  bairro text,
  complemento text,
  cidade text,
  pagamento text,
  troco text,
  itens jsonb DEFAULT '[]'::jsonb,
  subtotal numeric,
  taxa_entrega numeric,
  desconto_pontos numeric,
  desconto_cupom numeric,
  cupom text,
  total numeric,
  status text,
  obs text,
  resg_pontos numeric,
  impresso boolean DEFAULT false,
  dados_impressao jsonb,
  criado_em timestamptz DEFAULT now(),
  atualizado_em timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pedidos_rest_idx ON pedidos (restaurante_id);
CREATE INDEX IF NOT EXISTS pedidos_status_idx ON pedidos (restaurante_id, status);

CREATE TABLE IF NOT EXISTS historico_pedidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid,
  restaurante_id uuid REFERENCES restaurantes(id) ON DELETE CASCADE,
  dados jsonb DEFAULT '{}'::jsonb,
  criado_em timestamptz DEFAULT now(),
  UNIQUE (pedido_id, restaurante_id)
);

CREATE TABLE IF NOT EXISTS tracking_config (
  id text PRIMARY KEY DEFAULT 'sistema',
  pixel_cadastro text DEFAULT '',
  pixel_planos text DEFAULT '',
  mp_link_mensal text DEFAULT '',
  mp_link_trimestral text DEFAULT '',
  mp_link_anual text DEFAULT '',
  url_obrigado text DEFAULT '',
  atualizado_em timestamptz DEFAULT now()
);
INSERT INTO tracking_config (id) VALUES ('sistema') ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS tutoriais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text,
  url text,
  descricao text,
  ordem int DEFAULT 1,
  criado_em timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS leads_zira (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text,
  email text,
  telefone text,
  nome_rest text,
  cidade text,
  estado text,
  tipo_negocio text,
  faturamento text,
  status text,
  plano text,
  cupom_usado text,
  kiwify_order_id text,
  rest_id uuid,
  criado_em timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS assistente_status (
  restaurante_id uuid PRIMARY KEY REFERENCES restaurantes(id) ON DELETE CASCADE,
  online boolean DEFAULT false,
  impressora text,
  impressoras jsonb DEFAULT '[]'::jsonb,
  ativar boolean DEFAULT false,
  auto_impressao boolean DEFAULT false,
  auto_aceitar boolean DEFAULT false,
  largura int DEFAULT 80,
  loja_nome text,
  atualizado_em timestamptz DEFAULT now()
);

CREATE OR REPLACE FUNCTION incrementar_uso_cupom(p_codigo text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE cupons_zira SET usos = COALESCE(usos, 0) + 1 WHERE lower(codigo) = lower(p_codigo);
END;
$$;
