$ErrorActionPreference = 'Stop'

$packageDirectory = Join-Path $PSScriptRoot '.aws-package'
if (Test-Path $packageDirectory) {
  throw 'The .aws-package folder already exists. Remove that generated folder before preparing a fresh AWS package.'
}

New-Item -ItemType Directory -Path $packageDirectory | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'package.json') $packageDirectory
Copy-Item (Join-Path $PSScriptRoot 'package-lock.json') $packageDirectory
Copy-Item (Join-Path $PSScriptRoot 'app.js') $packageDirectory
Copy-Item (Join-Path $PSScriptRoot 'lambda.js') $packageDirectory
Copy-Item (Join-Path $PSScriptRoot 'models') $packageDirectory -Recurse
Copy-Item (Join-Path $PSScriptRoot 'routes') $packageDirectory -Recurse

Write-Output "Prepared AWS source package without .env: $packageDirectory"
