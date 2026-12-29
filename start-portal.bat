@echo off
cd /d "%~dp0"
echo Starting Ropar District 103 Teachers Portal at http://localhost:8080 ...
start http://localhost:8080
python local_server.py
