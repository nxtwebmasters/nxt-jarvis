<#
  Backs up the separate Jarvis app before it is replaced by the assistant in Nxt Work Suite.
  It saves the whole database, then restores the copy in a temporary container to prove that it works.

  Nothing is deleted. With -Stop, the Jarvis containers are also stopped, and stay stopped after a restart.
  To go back: docker compose start

  Examples:
    .\scripts\retire-jarvis.ps1          # backup only
    .\scripts\retire-jarvis.ps1 -Stop    # backup, then stop Jarvis

  The backup is private: it contains your conversations and sign-in data. Keep it off git and shared folders.
#>
param(
  [string]$Folder = (Join-Path ([Environment]::GetFolderPath('UserProfile')) "jarvis-backup-$(Get-Date -Format 'yyyy-MM-dd-HHmm')"),
  [switch]$Stop,
  [string]$Container = 'jarvis-postgres',
  [string]$User = 'jarvis',
  [string]$Database = 'jarvis_db',
  [string[]]$Containers = @('jarvis-frontend', 'jarvis-backend', 'jarvis-voice', 'jarvis-ai', 'jarvis-redis', 'jarvis-postgres')
)
$ErrorActionPreference = 'Stop'
$check = "jarvis-backup-check-$PID"
# The exact number of rows in every table
$count = "SELECT table_name || '=' || (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1"

function Invoke-Docker {
  $result = & docker @args
  if ($LASTEXITCODE) { throw "This step failed: docker $($args[0]) $($args[1]). The message above says why. Nothing was stopped or deleted." }
  $result
}
function Wait-Database([string]$Name, [string]$As, [string]$Db) {
  foreach ($try in 1..60) {
    # Over the network address, because the first start of a new database answers locally before it is ready
    & docker exec $Name pg_isready -q -h 127.0.0.1 -U $As -d $Db
    if ($LASTEXITCODE -eq 0) { return }
    Start-Sleep -Seconds 1
  }
  throw "The database in $Name did not start."
}

$running = Invoke-Docker inspect -f '{{.State.Running}}' $Container
$image = Invoke-Docker inspect -f '{{.Config.Image}}' $Container
New-Item -ItemType Directory -Force $Folder | Out-Null
$file = Join-Path $Folder 'jarvis-database.dump'
if (Test-Path $file) { throw "$file already exists. Choose another folder with -Folder." }

try {
  if ($running -ne 'true') {
    Write-Output 'Starting the Jarvis database for the backup...'
    Invoke-Docker start $Container | Out-Null
  }
  Wait-Database $Container $User $Database

  Write-Output 'Saving the database...'
  Invoke-Docker exec $Container pg_dump -Fc -U $User -d $Database -f /tmp/jarvis.dump
  Invoke-Docker cp "${Container}:/tmp/jarvis.dump" $file | Out-Null
  $before = Invoke-Docker exec $Container psql -At -U $User -d $Database -c $count

  Write-Output 'Checking that the copy can be restored...'
  Invoke-Docker run -d --name $check -e POSTGRES_PASSWORD=check $image | Out-Null
  Wait-Database $check 'postgres' 'postgres'
  Invoke-Docker cp $file "${check}:/tmp/jarvis.dump" | Out-Null
  Invoke-Docker exec $check createdb -U postgres restored | Out-Null
  Invoke-Docker exec $check pg_restore --no-owner --no-privileges --exit-on-error -U postgres -d restored /tmp/jarvis.dump | Out-Null
  $after = Invoke-Docker exec $check psql -At -U postgres -d restored -c $count
  if (($before -join "`n") -ne ($after -join "`n")) { throw 'The restored copy has different contents. If Jarvis was in use, close it and run this again. Nothing was stopped or deleted.' }
  $before | Set-Content -Encoding utf8 (Join-Path $Folder 'row-counts.txt')
} finally {
  # Only the temporary files and the temporary container of this script. These may be missing, which is fine.
  $ErrorActionPreference = 'Continue'
  if (docker ps -aq --filter "name=^$check$") { docker rm -f -v $check | Out-Null }
  if ((docker inspect -f '{{.State.Running}}' $Container) -eq 'true') {
    docker exec $Container rm -f /tmp/jarvis.dump
    if ($running -ne 'true') { docker stop $Container | Out-Null }
  }
  $ErrorActionPreference = 'Stop'
}
Write-Output "Backup complete and checked: $file ($($before.Count) tables, $([math]::Round((Get-Item $file).Length / 1KB)) KB)"
Write-Output 'Also keep your .env file: without its ENCRYPTION_KEY, saved AI keys in the backup cannot be read.'

if ($Stop) {
  foreach ($name in $Containers) {
    if (docker ps -q --filter "name=^$name$") {
      Invoke-Docker stop $name | Out-Null
      Write-Output "Stopped $name"
    }
  }
  Write-Output 'Jarvis is stopped. Its data is still on this PC. To start it again: docker compose start'
}
