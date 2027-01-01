<#
  Saves the to-dos, lists, routines, reminders, memories and conversations of one Jarvis account to a file.
  Import that file in Nxt Work Suite under System Settings > Jarvis Assistant.

  The file is private. Delete it after the import, and do not add it to git.

  Example: .\scripts\export-for-nxt-suite.ps1 -Email you@example.com
#>
param(
  [Parameter(Mandatory = $true)][string]$Email,
  [string]$Output = (Join-Path ([Environment]::GetFolderPath('UserProfile')) 'jarvis-export.json'),
  [switch]$WithoutConversations,
  [string]$Container = 'jarvis-postgres',
  [string]$User = 'jarvis',
  [string]$Database = 'jarvis_db'
)
$ErrorActionPreference = 'Stop'
$chats = if ($WithoutConversations) { 'no' } else { 'yes' }

# The file is written inside the container and then copied, because PowerShell can damage non-English text in a pipe
docker cp (Join-Path $PSScriptRoot 'export-for-nxt-suite.sql') "${Container}:/tmp/jarvis-export.sql"
if ($LASTEXITCODE) { throw "The container $Container is not available. Start Jarvis first." }
try {
  docker exec $Container psql -q -At -U $User -d $Database -v "email=$Email" -v "chats=$chats" -f /tmp/jarvis-export.sql -o /tmp/jarvis-export.json
  if ($LASTEXITCODE) { throw 'The export failed. The message above says why.' }
  docker cp "${Container}:/tmp/jarvis-export.json" $Output
  if ($LASTEXITCODE) { throw "The file could not be saved to $Output." }
} finally {
  docker exec $Container rm -f /tmp/jarvis-export.sql /tmp/jarvis-export.json
}
$size = (Get-Item $Output).Length
if ($size -lt 20) { Remove-Item $Output; throw "There is no Jarvis account with the email $Email." }
Write-Output "Saved $Output ($([math]::Round($size / 1KB)) KB)."
if ($size -gt 9500000) { Write-Output 'This is too large to import. Run it again with -WithoutConversations.' }
