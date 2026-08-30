$ErrorActionPreference = "Stop"
$packageRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$repositoryRoot = Resolve-Path (Join-Path $packageRoot "..\..")
$emsdkRoot = if ($env:WEBLER_EMSDK_ROOT) { $env:WEBLER_EMSDK_ROOT } else { Join-Path $repositoryRoot ".tools\emsdk" }
$environmentScript = Join-Path $emsdkRoot "emsdk_env.ps1"
if (-not (Test-Path $environmentScript)) {
  throw "Emscripten is missing. Set WEBLER_EMSDK_ROOT or install emsdk at <repo>\.tools\emsdk."
}

& $environmentScript | Out-Null
$compilerDirectory = Join-Path $emsdkRoot "upstream\emscripten"
$compiler = @("em++.bat", "em++.exe") `
  | ForEach-Object { Join-Path $compilerDirectory $_ } `
  | Where-Object { Test-Path $_ } `
  | Select-Object -First 1
if (-not $compiler) {
  throw "Emscripten C++ compiler was not found in $compilerDirectory."
}
$outputDirectory = Join-Path $packageRoot "web\wasm"
New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
$output = Join-Path $outputDirectory "webler-core.mjs"

& $compiler `
  (Join-Path $packageRoot "core\Source\SynthEngine.cpp") `
  (Join-Path $packageRoot "web\Source\WasmExports.cpp") `
  "-I$(Join-Path $packageRoot 'core\Source')" `
  "-I$(Join-Path $packageRoot 'contract\cpp')" `
  -std=c++20 -O2 -fno-exceptions -fno-rtti `
  "-sWASM=1" "-sMODULARIZE=1" "-sEXPORT_ES6=1" "-sENVIRONMENT=worker" `
  "-sFILESYSTEM=0" "-sALLOW_MEMORY_GROWTH=0" "-sINITIAL_MEMORY=33554432" `
  "-sINCOMING_MODULE_JS_API=['locateFile','wasmBinary']" `
  "-sEXPORTED_RUNTIME_METHODS=HEAPF32" `
  "-sEXPORTED_FUNCTIONS=['_webler_create','_webler_destroy','_webler_prepare','_webler_reset','_webler_clear_events','_webler_add_note_event','_webler_add_parameter_event','_webler_set_parameter','_webler_set_portamento','_webler_get_parameter','_webler_process','_webler_output','_webler_active_voices']" `
  -o $output
exit $LASTEXITCODE
