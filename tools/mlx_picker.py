#!/usr/bin/env python3
"""Local MLX planner. One JSON request and one decision per line, no network."""
import json
from pathlib import Path
import sys
import mlx.core as mx
from mlx_lm import load

def pick(model, tokenizer, request):
    choices = request["options"]
    letters = list("ABCDEFGH"[:len(choices)])
    if not 2 <= len(choices) <= 8:
        raise ValueError("Expected 2 to 8 options")
    prompt = (
        "你是助手的工具选择器。根据用户目标和上一步的观察，选择下一步最合适的工具。"
        "需要查资料或日程时先读取，已有充分信息时再起草。仅当需求不清晰或不相关时才要求澄清。"
        "选择唯一最合适的选项，只回答字母。\n"
        "目标：" + request["goal"] + "\n已有观察：" + request["observed"] + "\n候选工具：\n"
        + "\n".join(f"{letter}. {description}" for letter, description in zip(letters, choices))
        + "\n最合适的选项为"
    )
    chat = [{"role": "user", "content": prompt}]
    ids = tokenizer.apply_chat_template(chat, tokenize=True, add_generation_prompt=True, enable_thinking=False)
    if hasattr(ids, "input_ids"):
        ids = ids.input_ids
    if not 0 < len(ids) <= 4096:
        raise ValueError("Invalid context length")
    candidates = [tokenizer.encode(x, add_special_tokens=False) for x in letters]
    if not all(len(encoded) == 1 for encoded in candidates):
        raise ValueError("Use a tokenizer with single-token A-H letters")
    logits = model(mx.array([ids]))[0, -1, :]
    scores = mx.softmax(logits[mx.array([v[0] for v in candidates])].astype(mx.float32))
    probs = [round(v, 5) for v in scores.tolist()]
    return {"index": max(range(len(probs)), key=probs.__getitem__), "weights": probs, "contextTokens": len(ids)}

def main():
    folder = Path(sys.argv[1]).expanduser().resolve(strict=True)
    if not folder.is_dir():
        raise ValueError("Expected a local MLX model directory")
    model, tokenizer = load(str(folder), tokenizer_config={"trust_remote_code": False})
    for line in sys.stdin:
        request = json.loads(line)
        print(json.dumps(pick(model, tokenizer, request)), flush=True)

if __name__ == "__main__":
    main()
