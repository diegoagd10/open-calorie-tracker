# Measurement

Define the input contract and expected outputs independently. Calculate the byte budget before generating data. Check each write against the remaining allowance, including separators and signs. Generate deterministic fixtures. Check normal, empty, malformed and boundary inputs before comparing speed. Count errors, retries and completed work.

Capture a baseline. Alternate repeated runs of each variant on the same inputs with equivalent tuning, warmup and resource limits. Measure elapsed time and peak memory per process. Include units, run counts, median and spread. For latency report tail behavior under a stated load. Record the environment and identify the limiting resource. If a difference falls inside the variation, report no measurable advantage. Bound extrapolation from smaller workloads.
