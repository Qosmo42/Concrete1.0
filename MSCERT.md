# Assinatura Digital de Código (Windows / SmartScreen)

Este guia explica como assinar digitalmente o executável (`Agent Virtual Umoni.exe`) e o instalador NSIS (`Agent Virtual Umoni Setup 1.0.0.exe`) para evitar o bloqueio do **Windows Defender SmartScreen** (*“O Windows protegeu o computador”*) na instalação.

> **Nota:** certificados autoassinados gerados localmente via PowerShell **não** removem o aviso do SmartScreen em computadores de terceiros. Para distribuição pública, é necessário um certificado emitido por uma Autoridade Certificadora confiável pelo Windows.

---

## Opção 1 — Microsoft Trusted Signing (Azure) *(Recomendado)*

O **Microsoft Trusted Signing** é o serviço oficial da Microsoft para assinatura de código na nuvem:
- **Custo aproximado:** US\$ 9,99/mês (plano Basic, sem necessidade de token USB/HSM físico).
- **Vantagem:** por ser emitido diretamente pela Microsoft, ganha reputação imediata no **Windows Defender SmartScreen**.

### Passo a passo
1. Acesse o [Portal do Azure](https://portal.azure.com/) e crie um recurso **Trusted Signing Account**.
2. Conclua a **Validação de Identidade** (*Identity Validation*) como desenvolvedor individual ou organização.
3. Crie um **Certificate Profile** do tipo **Public Trust**.
4. Adicione o bloco `azureSignOptions` dentro de `"win"` no arquivo `electron-builder.json`:

```json
"win": {
  "target": "nsis",
  "icon": "assets/icon.ico",
  "azureSignOptions": {
    "publisherName": "Seu Nome ou Empresa",
    "endpoint": "https://eus.codesigning.azure.net/",
    "certificateProfileName": "seu-perfil",
    "codeSigningAccountName": "sua-conta-signing"
  }
}
```

5. Autentique-se antes de gerar o build (via Azure CLI ou variáveis de ambiente):

```powershell
# Via Azure CLI:
az login

# Ou via Service Principal (ideal para CI/CD):
$env:AZURE_TENANT_ID     = "seu-tenant-id"
$env:AZURE_CLIENT_ID     = "seu-client-id"
$env:AZURE_CLIENT_SECRET = "seu-client-secret"
```

6. Execute o build normalmente:

```powershell
$env:NODE_OPTIONS = "--use-system-ca"
npm run build
```

O `electron-builder` assinará automaticamente tanto o executável principal quanto o instalador e o desinstalador em `dist/`.

---

## Opção 2 — Certificado `.pfx` Tradicional (Sectigo, DigiCert, SSL.com, Certisign)

Caso você já possua um certificado de assinatura de código no formato `.pfx` / `.p12`, não é necessário alterar o `electron-builder.json`. Basta definir as variáveis de ambiente antes do build:

```powershell
$env:CSC_LINK         = "C:\caminho\para\seu-certificado.pfx"
$env:CSC_KEY_PASSWORD = "sua-senha-do-certificado"
$env:NODE_OPTIONS     = "--use-system-ca"
npm run build
```

---

## Verificando a Assinatura após o Build

Para confirmar que o instalador gerado em `dist/` foi assinado corretamente, execute no PowerShell:

```powershell
Get-AuthenticodeSignature "dist\Agent Virtual Umoni Setup 1.0.0.exe" | Format-List
```

O campo `Status` deve retornar **`Valid`**.
