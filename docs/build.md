# Сборка

В Windows 11 x64 нужны .NET Framework 4.8, PowerShell и для установщика [NSIS 3](https://nsis.sourceforge.io/Download) в стандартном каталоге. В PowerShell из корня проекта запусти

```powershell
.\build.ps1
```

Скрипт загружает три пакета NuGet с проверкой SHA-256, создаёт приложение и мост расширения в dist, запускает тесты и при наличии NSIS собирает TimeCore-Setup-x64.exe. Для подключения расширения установи программу через этот EXE. [Инструкция](guide.md).

## Дополнительные проверки

```sh
node tests/check_ext.js
python -m pip install playwright==1.56.0
python -m playwright install chromium
python tests/check_ui.py
python tests/verify.py
```

Последняя проверка требует 7-Zip в PATH. Она распаковывает установщик и сравнивает содержимое с dist. Расширение и интерфейс используют имитацию API. Перед релизом проверь на Windows запуск, переход в трей, паузу, сон, смену даты и работу Chrome или Edge.

Для кросс-сборки из Linux задай BUILD_ROOT с распакованными пакетами из build.ps1 в каталогах по имени пакета, .NET Runtime 8.0.15 в корне и NSIS в системе или usr/bin и usr/share/nsis внутри BUILD_ROOT. Выполни bash build.sh и bash tests/check.sh на Debian x64 с libsqlite3.
