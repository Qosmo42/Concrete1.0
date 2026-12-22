# Nimbus Inference service

## Supported models
Nimbus Inference serves open-weight models from the Nimbus model catalogue and customer-supplied models, including models the customer has fine-tuned. Customers can upload their own fine-tuned model weights in standard safetensors format and serve them on dedicated inference endpoints.

## API compatibility
Nimbus Inference exposes a chat completions API that follows the widely used industry-standard request and response format, so existing client libraries and tools work by changing the base URL and API key. Streaming responses, function calling and JSON output mode are supported on the chat completions API.

## Performance and autoscaling
Dedicated inference endpoints autoscale between a customer-defined minimum and maximum number of replicas based on request queue depth. Customers can set a minimum replica count to keep latency predictable for production traffic. Nimbus publishes p50 and p95 latency metrics for every endpoint in the console and through the metrics API.

## Batch inference
Nimbus Batch runs large offline inference jobs against an uploaded file of requests at a lower price than real-time inference. Batch jobs complete within 24 hours and results are written to the customer's object storage bucket.

## Fine-tuning
Nimbus Fine-tune supports supervised fine-tuning and LoRA adapters on dedicated GPU clusters. Fine-tuned models remain the property of the customer and are only deployed to that customer's endpoints.
