# Fabrique la version en ligne du site (pages + actualites) dans le dossier "en-ligne".
param([string]$Sortie = (Join-Path $PSScriptRoot 'en-ligne'), [string]$SiteActuel = '')
$ErrorActionPreference = 'Stop'

$code = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'serveur.cs'), [Text.Encoding]::UTF8)
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Web.Extensions, System.Xml, System.Xml.Linq, System.Core

New-Item -ItemType Directory -Force $Sortie | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'public\*') $Sortie -Recurse -Force
[FcbServer]::Export($PSScriptRoot, $Sortie, $SiteActuel)
