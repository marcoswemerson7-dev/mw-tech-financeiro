---
name: mw-certidoes
description: Consulte CNPJ, emita e valide certidões oficiais brasileiras pela Central de Certidões do MW TECH CONTROL. Use para habilitação de fornecedores, regularidade fiscal, TCU, FGTS, CNDT, Receita Federal e renovação de documentos.
---

# MW Certidões

## Integração existente
- Produção: https://mw-tech-financeiro.vercel.app/certidoes
- API autenticada: POST /api/certificates, actions company e emit, cnpj e tipos opcionais.
- Código: api/_lib/certidoes/{catalog,registry,types,cnpj}.ts; connectors/tcu.ts e cadastro.ts.
- UI: src/pages/Certificates.tsx; armazenamento privado: supabase/functions/mw-certidoes.
- Operação: CERTIDOES.md.

## Fluxo
1. Valide o CNPJ conforme a versão do identificador suportada pelo conector. Não descarte letras de CNPJs alfanuméricos.
2. Consulte os dados cadastrais e determine UF/município. Diferencie dados cadastrais de certidões.
3. Use o conector público TCU existente para o documento consolidado; CEIS e CNEP compartilham esse PDF, não são emissões independentes.
4. Use o assistente local autorizado para portais protegidos: usuário resolve CAPTCHA/login e emite. Capture apenas PDF efetivamente entregue pelo emissor. Não imprima HTML como certidão.
5. Confira CNPJ, órgão, tipo, resultado e datas conforme o documento. Não invente validade, autenticidade ou resultado. SHA-256 comprova integridade, não autenticidade.
6. Preserve o original, histórico e permissões privadas; nunca marque como emitido sem PDF oficial. Se o banco estiver indisponível, permita download temporário e sinalize arquivamento pendente.
7. Use ZIP e PDF unificado existentes; preserve originais e evite duplicar o consolidado.
8. Renove automaticamente apenas conectores autorizados, sem custos adicionais não aprovados.

## Fornecedores externos analisados em 2026-12-13
- Dilligence: https://github.com/pqgventures/dilligence-mcp (MIT, instruções e manifestos de MCP remoto, não motor de emissão). https://dilligence.ia.br/api documenta POST /api/diligences, GET /api/diligences/:id e /wait. Identificadores receita-pgfn, tst-cndt, fgts-crf. API exige chave; 30 créditos iniciais, depois cobrança por documento. Não ativar, cadastrar conta ou enviar CNPJs sem autorização específica.
- Jus MCP: https://github.com/mcp-dir/jus-mcp (MIT, documentação e manifestos, servidor remoto https://api.mcp.ai/jus). Ferramentas jus_certidoes_cndt e jus_certidoes_fgts; cobrança prepaid_credits. Código interno de emissão e retorno de PDF não comprovados. Não ativar sem autorização.
- CNPJ API: https://github.com/cnpj-api/skills (MIT, scripts de validação e consulta, REST https://api.cnpj-api.com/v1 com token). Consulta cadastro e Simples; não substitui PDF oficial. Limite gratuito 5/min. BrasilAPI/CNPJ.ws existentes continuam preferenciais.

## Segurança e testes
Nunca contorne CAPTCHA, autenticação, bloqueios de acesso ou taxas. Não instale dependências ou copie código externo sem revisão de licença. Nunca exponha tokens. Não use PDFs fictícios em produção. Teste conectores novos isoladamente e confirme respostas reais antes de habilitar no catálogo. Execute lint, build, testes de autenticação e fluxo logado. Não altere outros módulos.
