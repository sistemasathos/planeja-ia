# Trilha de auditoria

O navegador chama `registrar_auditoria`. A função lê o ator em `auth.uid()` e grava `created_at` com `now()`. Não há argumento para autor nem para horário.

Um gatilho repete essa regra em todo insert. Outro gatilho recusa update. Delete direto do usuário autenticado também é recusado. A limpeza antiga, executada como dono do banco e só por administrador, continua podendo apagar evento vencido.

`authenticated` não tem `INSERT`, `UPDATE` nem `DELETE` em `audit_logs`. `service_role` não tem `UPDATE`. A policy que aceitava insert com `actor_id = auth.uid()` foi removida nesta migração.

A função só aceita as ações e entidades que as telas já gravam. Papel `consulta` não executa. CPF, CNPJ, e-mail, telefone, senha e token são retirados do payload antes de gravar. Um lote guarda os ids que a gravação devolveu. Acima de 80 ids, o registro é partido e cada parte lista só os seus.

Se a função falha, a alteração de negócio já feita permanece e a tela mostra que a auditoria não foi gravada.

A migração é `supabase/migrations/20261203160000_audit_registrar.sql`. O responsável informou, em 03/12/2026, que a aplicou. O schema remoto não foi relido nesta sessão.
