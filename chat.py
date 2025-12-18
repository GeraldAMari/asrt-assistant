from transformers import AutoModelForCausalLM, AutoTokenizer
import torch

model_name = "TheBloke/Mistral-7B-Chat-GPTQ"  # example quantized model

tokenizer = AutoTokenizer.from_pretrained(model_name)
model = AutoModelForCausalLM.from_pretrained(model_name, torch_dtype=torch.float16, device_map="auto")

print("✅ Model loaded. Type your message and press Enter.\nType 'quit' to exit.")

while True:
    text = input("You: ")
    if text.lower() == "quit":
        break
    inputs = tokenizer(text, return_tensors="pt").to(model.device)
    outputs = model.generate(**inputs, max_new_tokens=200)
    reply = tokenizer.decode(outputs[0], skip_special_tokens=True)
    print(f"Assistant: {reply}\n")
