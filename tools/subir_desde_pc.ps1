# Sube desde el PC los datos de la web a Supabase (y, la primera vez, las marcas).
# Pide la clave secreta del proyecto (sb_secret_… o service_role) sin mostrarla ni guardarla en ningún archivo.
#
# Uso (desde la carpeta sema-web):
#   powershell -ExecutionPolicy Bypass -File tools\subir_desde_pc.ps1            # datos de docs\datos-local
#   powershell -ExecutionPolicy Bypass -File tools\subir_desde_pc.ps1 -Marcas    # además, importa privado\marcas-iniciales.json
param([switch]$Marcas)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$cfg = Get-Content (Join-Path $raiz 'docs\config.js') -Raw
if ($cfg -notmatch "supabaseUrl:\s*'([^']+)'") { throw 'No hay supabaseUrl en docs\config.js' }
$env:SUPABASE_URL = $Matches[1]

$seguro = Read-Host 'Pega la clave secreta de Supabase (no se verá)' -AsSecureString
$env:SUPABASE_SERVICE_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro))
try {
    if ($Marcas) { python -I (Join-Path $raiz 'tools\subir_supabase.py') --marcas (Join-Path $raiz 'privado\marcas-iniciales.json') }
    python -I (Join-Path $raiz 'tools\subir_supabase.py') (Join-Path $raiz 'docs\datos-local')
}
finally {
    Remove-Item Env:SUPABASE_SERVICE_KEY -ErrorAction SilentlyContinue
}
