-- SEQ-19. Somente leitura. Rodar numa cópia ou no banco local.
-- psql "postgresql://postgres@127.0.0.1:PORTA/postgres" -v ON_ERROR_STOP=1 -f scripts/diagnostico-dominio.sql
--
-- O resultado não traz nome, CPF, e-mail nem CNPJ. Pessoa e documento aparecem
-- como prefixo de id, tamanho do texto ou os 12 primeiros caracteres de md5.
--
-- Classes exclusivas de contrato, nesta ordem:
--   sem_secretaria_id, secretaria_id_inexistente, texto_diverge_do_cadastro,
--   item_aponta_outra_secretaria, uma_referencia.
-- A soma dessas classes fecha com os contratos sem deleted_at.
--
-- No contrato, cada dotação guarda a própria quantidade. A comparação com
-- contrato_itens.quantidade vale quando existe exatamente uma alocação
-- positiva, que é o formato gravado em useAutorizarGeracao. Várias alocações
-- não são somadas. A soma por unidade orçamentária é regra do IRP, não deste
-- relatório de contrato. Sem alocação positiva, o caso sai para decisão.
-- Na importação, contratoImport.agruparContratos pula dotação ignorada ou com
-- quantidade <= 0, e também item excluido. Essas linhas ficam fora da soma.

BEGIN READ ONLY;

-- 00. Base
SELECT
  (SELECT count(*) FROM public.contratos) AS contratos,
  (SELECT count(*) FROM public.contratos WHERE deleted_at IS NULL) AS contratos_vivos,
  (SELECT count(*) FROM public.contratos WHERE deleted_at IS NOT NULL) AS contratos_apagados,
  (SELECT count(*) FROM public.contrato_itens i JOIN public.contratos c ON c.id = i.contrato_id WHERE c.deleted_at IS NULL) AS itens_vivos,
  (SELECT count(*) FROM public.contrato_itens i JOIN public.contratos c ON c.id = i.contrato_id WHERE c.deleted_at IS NOT NULL) AS itens_de_contrato_apagado,
  (SELECT count(*) FROM public.secretarias) AS secretarias,
  (SELECT count(*) FROM public.contrato_item_dotacoes) AS alocacoes,
  (SELECT count(*) FROM public.contrato_atores) AS atores,
  (SELECT count(*) FROM public.contrato_import_itens) AS itens_importacao,
  (SELECT count(*) FROM public.m2a_itens) AS itens_portal;

-- 01. Secretaria: várias linhas na mesma sigla ou no mesmo número
SELECT
  sigla,
  count(*) AS linhas,
  count(DISTINCT numero) AS numeros,
  count(DISTINCT m2a_orgao_id) AS orgaos,
  count(DISTINCT m2a_uo_id) AS uos,
  count(DISTINCT m2a_dot_id) AS dots,
  count(DISTINCT nullif(btrim(coalesce(m2a_dotacao_default, '')), '')) AS textos_dotacao
FROM public.secretarias
GROUP BY sigla
HAVING count(*) > 1
ORDER BY linhas DESC, sigla;

SELECT
  numero,
  count(*) AS linhas,
  count(DISTINCT sigla) AS siglas
FROM public.secretarias
GROUP BY numero
HAVING count(*) > 1
ORDER BY linhas DESC, numero;

SELECT
  m2a_dot_id,
  count(*) AS linhas,
  count(DISTINCT sigla) AS siglas
FROM public.secretarias
WHERE m2a_dot_id IS NOT NULL AND btrim(m2a_dot_id) <> ''
GROUP BY m2a_dot_id
HAVING count(*) > 1
ORDER BY linhas DESC;

SELECT
  count(*) AS linhas,
  count(*) FILTER (WHERE m2a_orgao_id IS NULL OR btrim(m2a_orgao_id) = '') AS sem_orgao,
  count(*) FILTER (WHERE m2a_uo_id IS NULL OR btrim(m2a_uo_id) = '') AS sem_uo,
  count(*) FILTER (WHERE m2a_dot_id IS NULL OR btrim(m2a_dot_id) = '') AS sem_dot,
  count(*) FILTER (WHERE m2a_dotacao_default IS NULL OR btrim(m2a_dotacao_default) = '') AS sem_texto_dotacao,
  count(*) FILTER (WHERE origem_legada) AS origem_legada,
  count(*) FILTER (WHERE NOT ativa) AS inativas
FROM public.secretarias;

SELECT
  count(*) AS equivalencias,
  count(DISTINCT secretaria_id) AS secretarias,
  count(DISTINCT unidade_gestora_m2a_id) AS unidades
FROM public.secretaria_unidades_equivalentes;

-- 02. Contrato e secretaria. Sinais podem se sobrepor. A classe exclusiva fecha a conta.
WITH dots AS (
  SELECT
    ci.contrato_id,
    bool_or(d.secretaria_id IS NOT NULL AND d.secretaria_id IS DISTINCT FROM c.secretaria_id) AS id_item_diferente,
    bool_or(
      btrim(d.secretaria_sigla) <> ''
      AND btrim(d.secretaria_sigla) IS DISTINCT FROM btrim(c.secretaria_sigla)
    ) AS sigla_item_diferente
  FROM public.contrato_item_dotacoes d
  JOIN public.contrato_itens ci ON ci.id = d.item_id
  JOIN public.contratos c ON c.id = ci.contrato_id AND c.deleted_at IS NULL
  GROUP BY ci.contrato_id, c.secretaria_id, c.secretaria_sigla
),
vivo AS (
  SELECT
    c.id,
    c.secretaria_id,
    (s.id IS NULL AND c.secretaria_id IS NOT NULL) AS id_inexistente,
    (
      s.id IS NOT NULL
      AND (
        c.secretaria_sigla IS DISTINCT FROM s.sigla
        OR c.secretaria_num IS DISTINCT FROM s.numero
        OR c.secretaria_nome IS DISTINCT FROM s.nome
      )
    ) AS texto_diverge,
    coalesce(dots.id_item_diferente, false) OR coalesce(dots.sigla_item_diferente, false) AS item_outra
  FROM public.contratos c
  LEFT JOIN public.secretarias s ON s.id = c.secretaria_id
  LEFT JOIN dots ON dots.contrato_id = c.id
  WHERE c.deleted_at IS NULL
)
SELECT
  count(*) FILTER (WHERE secretaria_id IS NULL) AS sem_secretaria_id,
  count(*) FILTER (WHERE id_inexistente) AS secretaria_id_inexistente,
  count(*) FILTER (WHERE texto_diverge) AS texto_diverge_do_cadastro,
  count(*) FILTER (WHERE item_outra) AS item_aponta_outra_secretaria
FROM vivo;

WITH dots AS (
  SELECT
    ci.contrato_id,
    bool_or(d.secretaria_id IS NOT NULL AND d.secretaria_id IS DISTINCT FROM c.secretaria_id) AS id_item_diferente,
    bool_or(
      btrim(d.secretaria_sigla) <> ''
      AND btrim(d.secretaria_sigla) IS DISTINCT FROM btrim(c.secretaria_sigla)
    ) AS sigla_item_diferente
  FROM public.contrato_item_dotacoes d
  JOIN public.contrato_itens ci ON ci.id = d.item_id
  JOIN public.contratos c ON c.id = ci.contrato_id AND c.deleted_at IS NULL
  GROUP BY ci.contrato_id, c.secretaria_id, c.secretaria_sigla
),
classe AS (
  SELECT
    CASE
      WHEN c.secretaria_id IS NULL THEN 'sem_secretaria_id'
      WHEN s.id IS NULL THEN 'secretaria_id_inexistente'
      WHEN c.secretaria_sigla IS DISTINCT FROM s.sigla
        OR c.secretaria_num IS DISTINCT FROM s.numero
        OR c.secretaria_nome IS DISTINCT FROM s.nome THEN 'texto_diverge_do_cadastro'
      WHEN coalesce(dots.id_item_diferente, false) OR coalesce(dots.sigla_item_diferente, false) THEN 'item_aponta_outra_secretaria'
      ELSE 'uma_referencia'
    END AS classe
  FROM public.contratos c
  LEFT JOIN public.secretarias s ON s.id = c.secretaria_id
  LEFT JOIN dots ON dots.contrato_id = c.id
  WHERE c.deleted_at IS NULL
)
SELECT classe, count(*) AS linhas
FROM classe
GROUP BY classe
ORDER BY classe;

-- 03. Quantidade. Só uma alocação positiva entra na comparação.
WITH aloc AS (
  SELECT
    item_id,
    count(*) FILTER (WHERE quantidade_alocada > 0) AS positivas,
    coalesce(sum(quantidade_alocada) FILTER (WHERE quantidade_alocada > 0), 0) AS soma_positiva
  FROM public.contrato_item_dotacoes
  GROUP BY item_id
),
item AS (
  SELECT
    i.id,
    CASE
      WHEN coalesce(a.positivas, 0) = 0 THEN 'sem_alocacao_positiva'
      WHEN a.positivas = 1 AND a.soma_positiva = i.quantidade THEN 'uma_alocacao_igual'
      WHEN a.positivas = 1 THEN 'uma_alocacao_diverge'
      ELSE 'varias_alocacoes'
    END AS classe
  FROM public.contrato_itens i
  JOIN public.contratos c ON c.id = i.contrato_id AND c.deleted_at IS NULL
  LEFT JOIN aloc a ON a.item_id = i.id
)
SELECT classe, count(*) AS linhas
FROM item
GROUP BY classe
ORDER BY classe;

SELECT
  count(*) FILTER (WHERE d.ignorado OR d.quantidade <= 0 OR i.excluido) AS fora_da_soma,
  count(*) FILTER (WHERE NOT d.ignorado AND d.quantidade > 0 AND NOT i.excluido) AS entram_na_soma,
  count(*) FILTER (WHERE i.excluido) AS de_item_excluido,
  count(*) FILTER (WHERE d.ignorado AND NOT i.excluido) AS ignoradas,
  count(*) FILTER (WHERE d.quantidade <= 0 AND NOT d.ignorado AND NOT i.excluido) AS quantidade_zero
FROM public.contrato_import_dotacoes d
JOIN public.contrato_import_itens i ON i.id = d.item_id;

SELECT count(*) AS itens_importacao_sem_dotacao_ativa
FROM public.contrato_import_itens i
WHERE NOT i.excluido
  AND NOT EXISTS (
    SELECT 1
    FROM public.contrato_import_dotacoes d
    WHERE d.item_id = i.id
      AND NOT d.ignorado
      AND d.quantidade > 0
  );

-- 04. Pessoa. Texto do contrato, ator, cadastro e portal ficam separados.
SELECT
  count(*) FILTER (WHERE btrim(c.fiscal) <> '' AND NOT EXISTS (
    SELECT 1 FROM public.contrato_atores a WHERE a.contrato_id = c.id AND a.tipo = 'fiscal'
  )) AS fiscal_so_texto,
  count(*) FILTER (WHERE btrim(c.preposto) <> '' AND NOT EXISTS (
    SELECT 1 FROM public.contrato_atores a WHERE a.contrato_id = c.id AND a.tipo = 'preposto'
  )) AS preposto_so_texto,
  count(*) FILTER (WHERE NOT EXISTS (
    SELECT 1 FROM public.contrato_atores a WHERE a.contrato_id = c.id AND a.tipo = 'gestor'
  )) AS sem_ator_gestor,
  count(*) FILTER (WHERE btrim(c.fiscal) = '') AS fiscal_vazio,
  count(*) FILTER (WHERE btrim(c.preposto) = '') AS preposto_vazio
FROM public.contratos c
WHERE c.deleted_at IS NULL;

SELECT
  a.tipo,
  count(*) AS atores,
  count(*) FILTER (WHERE a.m2a_pessoa_id IS NULL OR btrim(a.m2a_pessoa_id) = '') AS sem_id_portal,
  count(*) FILTER (WHERE a.cpf IS NOT NULL AND btrim(a.cpf) <> '') AS com_cpf,
  count(DISTINCT left(md5(lower(btrim(a.nome))), 12)) FILTER (WHERE btrim(a.nome) <> '') AS nomes_distintos
FROM public.contrato_atores a
GROUP BY a.tipo
ORDER BY a.tipo;

SELECT
  left(md5(lower(btrim(nome))), 12) AS nome_ref,
  tipo,
  count(*) AS linhas,
  count(DISTINCT contrato_id) AS contratos
FROM public.contrato_atores
WHERE btrim(nome) <> ''
GROUP BY 1, 2
HAVING count(*) > 1
ORDER BY linhas DESC, nome_ref
LIMIT 40;

SELECT
  count(*) FILTER (
    WHERE a.tipo = 'fiscal'
      AND btrim(coalesce(s.m2a_fiscal_nome, '')) <> ''
      AND btrim(a.nome) <> ''
      AND lower(btrim(a.nome)) IS DISTINCT FROM lower(btrim(s.m2a_fiscal_nome))
  ) AS fiscal_ator_diferente_da_secretaria,
  count(*) FILTER (
    WHERE a.tipo = 'gestor'
      AND btrim(coalesce(s.m2a_gestor_nome, '')) <> ''
      AND btrim(a.nome) <> ''
      AND lower(btrim(a.nome)) IS DISTINCT FROM lower(btrim(s.m2a_gestor_nome))
  ) AS gestor_ator_diferente_da_secretaria
FROM public.contrato_atores a
JOIN public.contratos c ON c.id = a.contrato_id AND c.deleted_at IS NULL
LEFT JOIN public.secretarias s ON s.id = c.secretaria_id
WHERE a.tipo IN ('fiscal', 'gestor');

SELECT
  count(*) AS prepostos_cadastrados,
  count(*) FILTER (WHERE NOT ativo) AS inativos,
  count(*) FILTER (WHERE fornecedor_cnpj IS NULL OR btrim(fornecedor_cnpj) = '') AS sem_cnpj
FROM public.fornecedores_prepostos;

SELECT
  left(md5(lower(btrim(preposto_nome))), 12) AS nome_ref,
  count(*) AS linhas,
  count(DISTINCT fornecedor_nome_norm) AS fornecedores
FROM public.fornecedores_prepostos
WHERE btrim(preposto_nome) <> ''
GROUP BY 1
HAVING count(*) > 1
ORDER BY linhas DESC
LIMIT 40;

SELECT
  count(*) AS servidores,
  count(*) FILTER (WHERE NOT ativo) AS inativos,
  count(*) FILTER (WHERE cpf IS NULL OR btrim(cpf) = '') AS sem_cpf,
  count(DISTINCT m2a_id) AS ids_portal
FROM public.m2a_servidores;

SELECT
  left(md5(cpf), 12) AS cpf_ref,
  count(*) AS linhas,
  count(DISTINCT secretaria_id) AS secretarias,
  count(DISTINCT papel) AS papeis
FROM public.secretaria_contatos
GROUP BY md5(cpf)
HAVING count(*) > 1
ORDER BY linhas DESC
LIMIT 40;

-- 05. Status de envio e documentos. contratos.status é o cadastro, não o envio.
SELECT
  status_envio_m2a,
  count(*) AS contratos,
  max(updated_at) AS atualizado_em,
  count(*) FILTER (WHERE m2a_contrato_id IS NOT NULL AND btrim(m2a_contrato_id) <> '') AS com_id_portal,
  count(*) FILTER (WHERE enviado_m2a_em IS NOT NULL) AS com_data_envio,
  count(*) FILTER (WHERE ultimo_erro_m2a IS NOT NULL AND btrim(ultimo_erro_m2a) <> '') AS com_erro
FROM public.contratos
WHERE deleted_at IS NULL
GROUP BY status_envio_m2a
ORDER BY contratos DESC, status_envio_m2a;

SELECT status, count(*) AS contratos
FROM public.contratos
WHERE deleted_at IS NULL
GROUP BY status
ORDER BY contratos DESC, status;

SELECT
  c.status_envio_m2a,
  count(doc.id) AS documentos,
  count(doc.m2a_documento_id) FILTER (WHERE doc.m2a_documento_id IS NOT NULL AND btrim(doc.m2a_documento_id) <> '') AS documentos_com_id_portal
FROM public.contratos c
LEFT JOIN public.contrato_documentos doc ON doc.contrato_id = c.id
WHERE c.deleted_at IS NULL
GROUP BY c.status_envio_m2a
ORDER BY c.status_envio_m2a;

SELECT status, count(*) AS jobs, max(updated_at) AS atualizado_em
FROM public.contrato_import_jobs
GROUP BY status
ORDER BY jobs DESC, status;

SELECT m2a_match_status, count(*) AS itens
FROM public.contrato_import_itens
GROUP BY m2a_match_status
ORDER BY itens DESC, m2a_match_status;

SELECT m2a_status, status, count(*) AS linhas
FROM public.irp_job_secretarias
GROUP BY m2a_status, status
ORDER BY linhas DESC, m2a_status, status;

-- 06. Item. Mesma descrição e mesma unidade é grupo repetido. Unidades diferentes não fecham equivalência.
WITH norm AS (
  SELECT
    id,
    contrato_id,
    md5(lower(btrim(descricao))) AS descricao_ref,
    coalesce(nullif(lower(btrim(unidade)), ''), '(vazia)') AS unidade_ref
  FROM public.contrato_itens
  WHERE btrim(descricao) <> ''
)
SELECT
  count(*) FILTER (WHERE linhas > 1) AS grupos_mesma_descricao_e_unidade,
  coalesce(sum(linhas) FILTER (WHERE linhas > 1), 0) AS linhas_nesses_grupos
FROM (
  SELECT descricao_ref, unidade_ref, count(*) AS linhas
  FROM norm
  GROUP BY descricao_ref, unidade_ref
) g;

WITH norm AS (
  SELECT
    md5(lower(btrim(descricao))) AS descricao_ref,
    coalesce(nullif(lower(btrim(unidade)), ''), '(vazia)') AS unidade_ref
  FROM public.contrato_itens
  WHERE btrim(descricao) <> ''
)
SELECT count(*) AS descricoes_com_unidades_diferentes
FROM (
  SELECT descricao_ref
  FROM norm
  GROUP BY descricao_ref
  HAVING count(DISTINCT unidade_ref) > 1
) g;

WITH norm AS (
  SELECT
    md5(lower(btrim(coalesce(descricao, '')))) AS descricao_ref,
    coalesce(nullif(lower(btrim(unidade)), ''), '(vazia)') AS unidade_ref
  FROM public.m2a_itens
  WHERE descricao IS NOT NULL AND btrim(descricao) <> ''
)
SELECT
  count(*) FILTER (WHERE linhas > 1) AS grupos_portal,
  coalesce(sum(linhas) FILTER (WHERE linhas > 1), 0) AS linhas_portal
FROM (
  SELECT descricao_ref, unidade_ref, count(*) AS linhas
  FROM norm
  GROUP BY descricao_ref, unidade_ref
) g;

SELECT
  count(*) AS itens_vivos,
  count(*) FILTER (WHERE i.m2a_item_id IS NULL OR btrim(i.m2a_item_id) = '') AS sem_id_portal
FROM public.contrato_itens i
JOIN public.contratos c ON c.id = i.contrato_id AND c.deleted_at IS NULL;

-- 07. Amostra. Prefixo de id, sem texto de pessoa.
WITH dots AS (
  SELECT
    ci.contrato_id,
    bool_or(d.secretaria_id IS NOT NULL AND d.secretaria_id IS DISTINCT FROM c.secretaria_id) AS id_item_diferente,
    bool_or(
      btrim(d.secretaria_sigla) <> ''
      AND btrim(d.secretaria_sigla) IS DISTINCT FROM btrim(c.secretaria_sigla)
    ) AS sigla_item_diferente
  FROM public.contrato_item_dotacoes d
  JOIN public.contrato_itens ci ON ci.id = d.item_id
  JOIN public.contratos c ON c.id = ci.contrato_id AND c.deleted_at IS NULL
  GROUP BY ci.contrato_id, c.secretaria_id, c.secretaria_sigla
),
classe AS (
  SELECT
    c.id,
    CASE
      WHEN c.secretaria_id IS NULL THEN 'sem_secretaria_id'
      WHEN s.id IS NULL THEN 'secretaria_id_inexistente'
      WHEN c.secretaria_sigla IS DISTINCT FROM s.sigla
        OR c.secretaria_num IS DISTINCT FROM s.numero
        OR c.secretaria_nome IS DISTINCT FROM s.nome THEN 'texto_diverge_do_cadastro'
      WHEN coalesce(dots.id_item_diferente, false) OR coalesce(dots.sigla_item_diferente, false) THEN 'item_aponta_outra_secretaria'
      ELSE 'uma_referencia'
    END AS classe
  FROM public.contratos c
  LEFT JOIN public.secretarias s ON s.id = c.secretaria_id
  LEFT JOIN dots ON dots.contrato_id = c.id
  WHERE c.deleted_at IS NULL
),
fila AS (
  SELECT classe, id, row_number() OVER (PARTITION BY classe ORDER BY id) AS n
  FROM classe
  WHERE classe <> 'uma_referencia'
)
SELECT classe, left(id::text, 8) AS id_prefixo
FROM fila
WHERE n <= 15
ORDER BY classe, id_prefixo;

WITH aloc AS (
  SELECT
    item_id,
    count(*) FILTER (WHERE quantidade_alocada > 0) AS positivas,
    coalesce(sum(quantidade_alocada) FILTER (WHERE quantidade_alocada > 0), 0) AS soma_positiva
  FROM public.contrato_item_dotacoes
  GROUP BY item_id
),
marcado AS (
  SELECT
    i.id,
    CASE
      WHEN coalesce(a.positivas, 0) = 0 THEN 'sem_alocacao_positiva'
      WHEN a.positivas = 1 AND a.soma_positiva = i.quantidade THEN 'uma_alocacao_igual'
      WHEN a.positivas = 1 THEN 'uma_alocacao_diverge'
      ELSE 'varias_alocacoes'
    END AS classe
  FROM public.contrato_itens i
  JOIN public.contratos c ON c.id = i.contrato_id AND c.deleted_at IS NULL
  LEFT JOIN aloc a ON a.item_id = i.id
),
fila AS (
  SELECT id, classe, row_number() OVER (PARTITION BY classe ORDER BY id) AS n
  FROM marcado
  WHERE classe <> 'uma_alocacao_igual'
)
SELECT classe, left(id::text, 8) AS id_prefixo
FROM fila
WHERE n <= 15
ORDER BY classe, id_prefixo;

SELECT
  count(*) FILTER (WHERE unidade_id IS NULL) AS irp_sem_unidade,
  count(*) FILTER (WHERE fiscal_servidor_id IS NULL) AS irp_sem_fiscal,
  count(*) FILTER (WHERE gestor_servidor_id IS NULL) AS irp_sem_gestor
FROM public.irp_job_secretarias;

-- 08. As três partições têm de fechar com a base.
WITH dots AS (
  SELECT
    ci.contrato_id,
    bool_or(d.secretaria_id IS NOT NULL AND d.secretaria_id IS DISTINCT FROM c.secretaria_id) AS id_item_diferente,
    bool_or(
      btrim(d.secretaria_sigla) <> ''
      AND btrim(d.secretaria_sigla) IS DISTINCT FROM btrim(c.secretaria_sigla)
    ) AS sigla_item_diferente
  FROM public.contrato_item_dotacoes d
  JOIN public.contrato_itens ci ON ci.id = d.item_id
  JOIN public.contratos c ON c.id = ci.contrato_id AND c.deleted_at IS NULL
  GROUP BY ci.contrato_id, c.secretaria_id, c.secretaria_sigla
),
contratos_classe AS (
  SELECT 1
  FROM public.contratos c
  LEFT JOIN public.secretarias s ON s.id = c.secretaria_id
  LEFT JOIN dots ON dots.contrato_id = c.id
  WHERE c.deleted_at IS NULL
),
aloc AS (
  SELECT item_id, count(*) FILTER (WHERE quantidade_alocada > 0) AS positivas, coalesce(sum(quantidade_alocada) FILTER (WHERE quantidade_alocada > 0), 0) AS soma_positiva
  FROM public.contrato_item_dotacoes
  GROUP BY item_id
),
itens_classe AS (
  SELECT 1
  FROM public.contrato_itens i
  JOIN public.contratos c ON c.id = i.contrato_id AND c.deleted_at IS NULL
  LEFT JOIN aloc a ON a.item_id = i.id
),
status_classe AS (
  SELECT 1 FROM public.contratos WHERE deleted_at IS NULL
)
SELECT
  'contratos' AS conferencia,
  (SELECT count(*) FROM public.contratos WHERE deleted_at IS NULL) AS base,
  (SELECT count(*) FROM contratos_classe) AS partes,
  (SELECT count(*) FROM public.contratos WHERE deleted_at IS NULL) = (SELECT count(*) FROM contratos_classe) AS fecha
UNION ALL
SELECT
  'itens',
  (SELECT count(*) FROM public.contrato_itens i JOIN public.contratos c ON c.id = i.contrato_id WHERE c.deleted_at IS NULL),
  (SELECT count(*) FROM itens_classe),
  (SELECT count(*) FROM public.contrato_itens i JOIN public.contratos c ON c.id = i.contrato_id WHERE c.deleted_at IS NULL) = (SELECT count(*) FROM itens_classe)
UNION ALL
SELECT
  'status_envio',
  (SELECT count(*) FROM public.contratos WHERE deleted_at IS NULL),
  (SELECT count(*) FROM status_classe),
  (SELECT count(*) FROM public.contratos WHERE deleted_at IS NULL) = (SELECT count(*) FROM status_classe);

ROLLBACK;
