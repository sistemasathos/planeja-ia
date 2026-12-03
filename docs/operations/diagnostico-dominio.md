# Diagnóstico de domínio

SEQ-19. O arquivo `scripts/diagnostico-dominio.sql` só lê. A transação abre como `READ ONLY` e termina em `ROLLBACK`. O resultado não traz nome, CPF, e-mail nem CNPJ.

```bash
psql "postgresql://postgres@127.0.0.1:PORTA/postgres" -v ON_ERROR_STOP=1 -f scripts/diagnostico-dominio.sql
```

A porta é a da cópia ou do banco local. O arquivo não aponta para produção.

## O que cada trecho pede para decidir

1. Secretaria. Várias linhas com a mesma sigla ou o mesmo número, e códigos `m2a_orgao_id`, `m2a_uo_id`, `m2a_dot_id` repetidos ou vazios. A decisão é se a linha extra é outra unidade ou outra dotação. O SQL não junta essas linhas.
2. Contrato. A classe exclusiva segue esta ordem: sem `secretaria_id`, id que não existe em `secretarias`, texto (`sigla`, `numero`, `nome`) diferente do cadastro, item cuja dotação aponta outra secretaria, uma referência só. A soma das classes fecha com os contratos sem `deleted_at`. Os quatro primeiros sinais também saem separados, porque um contrato pode ter mais de um.
3. Quantidade. No contrato, cada dotação guarda a própria quantidade. A comparação com `contrato_itens.quantidade` vale quando há exatamente uma alocação positiva. Várias alocações não são somadas num único item. No IRP, as dotações da mesma unidade orçamentária somam na quantidade da unidade. A coluna de soma da planilha, quando existe, já é essa quantidade consolidada. Na importação de contrato, dotação ignorada, quantidade menor ou igual a zero e item `excluido` ficam de fora, como em `agruparContratos`.
4. Pessoa. Fiscal e preposto escritos no contrato sem linha correspondente em `contrato_atores`. Gestor não tem coluna no contrato; o trecho conta contrato vivo sem ator `gestor`. Ator sem `m2a_pessoa_id`, nome repetido no mesmo tipo e nome do ator diferente do texto da secretaria saem como contagem. O cadastro de preposto e o de servidor não são fundidos com o texto do contrato.
5. Status. `status_envio_m2a` traz contagem, data mais recente, id no portal, data de envio, erro e documentos. `contratos.status` aparece à parte. Importação e IRP entram com o status que cada tabela já guarda.
6. Item. O grupo repetido é a mesma descrição normalizada com a mesma unidade. A mesma descrição com unidades diferentes fica em outro número e não é tratada como o mesmo item.
7. Amostra. Até 15 prefixos de id por classe, para contrato sem referência única e para item sem uma alocação positiva.
8. Conferência. Contratos, itens de contratos vivos e status de envio têm `fecha = true` quando a partição cobre a base.

Contrato apagado fica fora das classes e aparece na contagem inicial.
