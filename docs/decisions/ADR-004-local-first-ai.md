# ADR-004: Local-First AI and Hardware-Adaptive Model Routing

**Status:** Accepted  
**Date:** 2026-12-31

## Context
Jarvis must operate without mandatory paid AI API keys or cloud LLM subscriptions. Hardware inspection of the target Windows 11 host shows a 12-core Intel 12th Gen CPU, 15.69 GB total RAM (~4.6 GB free under desktop load), and no NVIDIA GPU (`nvidia-smi` unavailable).

## Decision
1. **Ollama** is the default local inference runtime (running natively on host or WSL2 for direct hardware access).
2. Cloud inference providers remain disabled by default. *(Extended by ADR-005: users may connect their own.)*
3. Implement a hardware-aware **Model Router** that selects quantized models appropriate for 16 GB CPU-first hosts:
   - Lightweight / fast chat / classification / extraction: `qwen2.5:1.5b` or `qwen2.5:3b`.
   - Reasoning / planning / coding (loaded on demand): `qwen2.5:7b-instruct-q4_K_M` or `qwen2.5-coder:7b-q4_K_M`.
   - Embeddings: `nomic-embed-text`.
4. Enforce `keep_alive` / lazy unloading policies so large models are not kept resident concurrently on 16 GB RAM.

## Consequences
- Full offline capability with zero API cost.
- Predictable memory footprint on 16 GB RAM machines, with graceful degradation if a larger model cannot fit.
