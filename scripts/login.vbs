Option Explicit
Dim args, shell
Set args = WScript.Arguments
Set shell = CreateObject("WScript.Shell")
shell.Run Chr(34) & args(0) & Chr(34) & " " & Chr(34) & args(1) & Chr(34) & " serve", 0, False
