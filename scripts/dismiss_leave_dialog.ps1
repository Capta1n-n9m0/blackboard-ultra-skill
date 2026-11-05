# Detect and dismiss Chrome's native "Leave site?" (beforeunload) dialog.
# It is browser UI, not page content: CDP Input and page JS cannot reach it,
# but UI Automation can. Usage:
#   dismiss_leave_dialog.ps1            -> report only
#   dismiss_leave_dialog.ps1 -Press Leave
#   dismiss_leave_dialog.ps1 -Press Cancel
param(
    [ValidateSet('None', 'Leave', 'Cancel')]
    [string]$Press = 'None'
)

Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ClassNameProperty, 'Chrome_WidgetWin_1')
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)

$found = $false
foreach ($w in $wins) {
    if ($w.Current.Name -notmatch 'Google Chrome') { continue }

    $txtCond = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
        [System.Windows.Automation.ControlType]::Text)
    $txts = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, $txtCond)

    $isDialog = $false
    foreach ($t in $txts) { if ($t.Current.Name -match 'Leave site\?') { $isDialog = $true } }
    if (-not $isDialog) { continue }

    $found = $true
    Write-Output ("DIALOG in window: " + $w.Current.Name)

    if ($Press -eq 'None') { continue }

    $btnCond = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::NameProperty, $Press)
    $btn = $w.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
    if ($null -eq $btn) {
        Write-Output ("button '" + $Press + "' not found")
        continue
    }
    $inv = $btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
    $inv.Invoke()
    Write-Output ("pressed " + $Press)
}

if (-not $found) { Write-Output 'no Leave site? dialog' }
