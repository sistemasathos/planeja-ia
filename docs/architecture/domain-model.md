# Modelo de domínio

Aprovado em 03/12/2026. A separação física está em `supabase/migrations/20261203190000_dominio_unidade_dotacao.sql`. Essa migration não foi aplicada na produção. Nenhuma coluna de `secretarias` sai. `contratos.secretaria_id` continua apontando para `secretarias`.

As contagens da SEQ-19 saíram do banco isolado. Não descrevem a produção. O SQL reexecutável é `scripts/diagnostico-dominio.sql`.

## O que cada tabela é hoje

| Tabela | Papel atual |
|---|---|
| `secretarias` | Uma linha mistura nome, sigla, número, órgão (`m2a_orgao_id`), unidade orçamentária (`m2a_uo_id`), dotação (`m2a_dot_id`, `m2a_dot_orgao_id`, `m2a_dotacao_default`) e os códigos de fiscal e gestor do envio. |
| `secretaria_unidades_equivalentes` | Liga uma linha de `secretarias` a uma unidade gestora do portal, por exercício. |
| `secretaria_contatos` | CPF e papel `gestor` ou `fiscal`. Não guarda nome. |
| `contratos` | Um `secretaria_id`. Também guarda cópia de sigla, número, nome e os textos `dotacao`, `fiscal` e `preposto`. Não há coluna de gestor. |
| `contrato_item_dotacoes` | Quantidade daquela dotação no item: sigla, texto da dotação, `secretaria_id` opcional e `quantidade_alocada`. |
| `contrato_atores` | Snapshot do nome no contrato. O editor também grava `fiscal_suplente`. |
| `fornecedores_prepostos` | Fornecedor e o nome do preposto. |
| `m2a_servidores` | Catálogo do portal: `m2a_id`, nome, CPF opcional e cargo `FISCAL`, `GESTOR` ou `PREPOSTO`. |
| `m2a_itens` | Item do portal, por processo e ata. |
| `contrato_itens` | Snapshot da contratação: descrição, unidade, quantidade e valores. |
| `contrato_import_itens` / `contrato_import_dotacoes` | Planilha ainda não virada em contrato. |
| `numeracao` | Contador por `secretaria_num`. |

O filtro de `/contratos` lista o nome da secretaria, sem sigla e sem dotação. O cadastro manual da mesma tela continua por sigla, porque a numeração ainda usa `secretarias.numero`. O envio em lote lê órgão, unidade, dotação, fiscal e gestor da linha de `secretaria_id`. O preposto enviado é o texto de `contratos.preposto`.

A planilha de IRP tem uma dotação por coluna. Três colunas já são a soma de uma unidade orçamentária, em `COLUNA_SOMA_POR_UO`: FUNDEB na coluna 30, FMS na 40 e FUNDO na 49. O envio do IRP hoje acumula a quantidade de cada coluna e também guarda essa soma pronta em `quantidades["soma:uo"]`.

A geração do contrato abre um contrato por dotação e copia a quantidade da coluna para o item e para `quantidade_alocada`.

## Regras aprovadas

```mermaid
flowchart LR
  filtro[Filtro: nome da secretaria]
  unidade[Unidade orçamentária]
  dotacao[Dotação da coluna]
  irp[IRP]
  contrato[Contrato]
  filtro --> unidade
  unidade --> dotacao
  dotacao -->|soma das colunas da unidade| irp
  dotacao -->|quantidade da própria coluna| contrato
```

1. O filtro lista a secretaria pelo nome, sem sigla e sem dotação. A sigla e o número continuam no cadastro e na numeração. A dotação só aparece na importação do processo e na importação de contratos.
2. Uma secretaria tem uma ou mais unidades orçamentárias. Uma unidade tem várias dotações, uma por coluna da planilha. Fundo, secretaria e os demais nomes desse nível são a unidade. MAC e Atenção Básica, no exemplo do Fundo Municipal de Saúde, são dotações dessa unidade.
3. No IRP, as dotações da mesma unidade somam e viram a quantidade da unidade. Se a planilha já traz a coluna de soma dessa unidade, essa coluna é a quantidade consolidada. As colunas parciais não entram de novo por cima dela. Sem coluna de soma, o IRP soma as colunas da unidade.
4. No contrato, a dotação não se junta. Cada coluna permanece com a própria quantidade. A coluna de soma não gera contrato.
5. O preposto do fornecedor fica em `fornecedores_prepostos`. Não entra em `m2a_servidores`. O cargo `PREPOSTO` desse catálogo não recebe preposto novo de fornecedor. As linhas que já existem no catálogo permanecem até uma migration própria.
6. Fiscal e gestor do envio continuam nos códigos da dotação usada na importação. O texto do contrato e `contrato_atores` são a cópia da época. Alterar o servidor não reescreve contrato antigo.
7. O item do contrato guarda a descrição, a unidade e a quantidade daquela contratação. O catálogo `m2a_itens` não altera esse snapshot. A mesma descrição com unidade diferente não é o mesmo item.
8. Registro sem CPF, sem CNPJ ou sem id do portal continua válido. Linha sem unidade ou sem dotação fica não mapeada. Nenhum código é inventado para preenchê-la.

## Tabelas acrescentadas

| Tabela | Papel |
|---|---|
| `cadastro_secretarias` | Uma linha por nome. É o texto do filtro. |
| `unidades_orcamentarias` | Uma linha por nome e `m2a_uo_id` preenchido. Sem esse código, a unidade não é criada. |
| `dotacoes` | Uma linha por `secretarias.id`. Guarda sigla, número e os códigos daquela dotação, inclusive fiscal e gestor. |
| `dominio_pendencias` | `sem_nome`, `sem_uo`, `sem_dotacao` e `orgao_divergente`. |

`backfill_dominio_orcamentario` pode rodar de novo. Não altera a contagem de `secretarias`, `contratos`, `processos`, `contrato_itens`, `contrato_item_dotacoes` nem `m2a_envio_preferencias`. Duas alocações do mesmo item continuam duas. Linha sem nome não entra no filtro. Linha sem unidade ou sem dotação entra no nome e fica na pendência. Órgãos diferentes na mesma unidade deixam `m2a_orgao_id` vazio e registram `orgao_divergente`.

O JSON de backup ainda não copia essas quatro tabelas. O backfill recria cadastro, unidade e dotação a partir de `secretarias`. O envio do IRP não mudou nesta etapa: a soma por unidade continua sendo a regra, e o código que acumula a coluna e a soma pronta permanece como está.
