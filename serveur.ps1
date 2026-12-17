param([int]$Port = 5080, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$url = "http://localhost:$Port/"

# Deja lance ? On ouvre simplement le site.
$busy = $false
try { $c = New-Object Net.Sockets.TcpClient('localhost', $Port); $c.Close(); $busy = $true } catch {}
if ($busy) {
    Write-Host "Le port $Port est deja utilise : le site tourne sans doute deja."
    if (-not $NoBrowser) { Start-Process $url }
    return
}

$code = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'serveur.cs'), [Text.Encoding]::UTF8)
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Web.Extensions, System.Xml, System.Xml.Linq, System.Core

if (-not $NoBrowser) { Start-Process $url }
[FcbServer]::Run($PSScriptRoot, $Port)
