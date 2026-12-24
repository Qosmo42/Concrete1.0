"""Build a tiny random Llama model + tokenizer locally (no downloads) for smoke tests."""
import sys
from tokenizers import Tokenizer, models, pre_tokenizers, trainers, decoders
from transformers import LlamaConfig, LlamaForCausalLM, PreTrainedTokenizerFast

out = sys.argv[1] if len(sys.argv) > 1 else "/tmp/tiny-llama"
specials = ["<unk>", "<s>", "</s>", "<|im_start|>", "<|im_end|>"]
tok = Tokenizer(models.BPE(unk_token="<unk>"))
tok.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
tok.decoder = decoders.ByteLevel()
corpus = ["user assistant system reverse the word classify sentiment positive negative hello world"] * 50
tok.train_from_iterator(corpus, trainers.BpeTrainer(vocab_size=600, special_tokens=specials,
                        initial_alphabet=pre_tokenizers.ByteLevel.alphabet()))
hf_tok = PreTrainedTokenizerFast(tokenizer_object=tok, unk_token="<unk>", bos_token="<s>", eos_token="</s>")
hf_tok.save_pretrained(out)
cfg = LlamaConfig(vocab_size=hf_tok.vocab_size if hasattr(hf_tok, "vocab_size") else 600, hidden_size=64,
                  intermediate_size=128, num_hidden_layers=2, num_attention_heads=4, num_key_value_heads=4,
                  max_position_embeddings=512, bos_token_id=1, eos_token_id=2)
cfg.vocab_size = len(hf_tok)
LlamaForCausalLM(cfg).save_pretrained(out)
print("tiny model at", out)
