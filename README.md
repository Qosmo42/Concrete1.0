# مكتبة funasr_onnx للغة APL

مكتبة funasr_onnx للغة APL. كلمات عربية للغة APL تلف حزمة Python الحقيقية `funasr_onnx`.

## التثبيت

```
عمار مكتبة تحميل funasr_onnx
```

أو من داخل مشروعك:

```apl
استورد funasr_onnx
```

## الاستخدام

المكتبة بتلف حزمة Python اسمها `funasr_onnx`، فلازم تكون متسطبة:

```
pip install funasr-onnx
```

## الكلمات اللي بتضيفها

**140 عنصراً عربياً** (الدوال: 140، الثوابت: 0).

| الكلمة | تقابل في Python | النوع |
|---|---|---|
| `فوناسر_أونكس_بارافورمير_بين_بارافورمير` | `funasr_onnx.paraformer_bin.Paraformer` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_بارافورمير_بلوت_واف_تيميستامب` | `funasr_onnx.paraformer_bin.Paraformer.plot_wave_timestamp` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_بارافورمير_حشو_فيتس` | `funasr_onnx.paraformer_bin.Paraformer.pad_feats` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_بارافورمير_حمّل_بيانات` | `funasr_onnx.paraformer_bin.Paraformer.load_data` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_بارافورمير_ديكود` | `funasr_onnx.paraformer_bin.Paraformer.decode` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_بارافورمير_ديكود_واحد` | `funasr_onnx.paraformer_bin.Paraformer.decode_one` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_بارافورمير_يكستراكت_فيت` | `funasr_onnx.paraformer_bin.Paraformer.extract_feat` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_بارافورمير_ينفير` | `funasr_onnx.paraformer_bin.Paraformer.infer` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_سيكو_بارافورمير` | `funasr_onnx.paraformer_bin.SeacoParaformer` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير` | `funasr_onnx.paraformer_bin.ContextualParaformer` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير_ب_ينفير` | `funasr_onnx.paraformer_bin.ContextualParaformer.bb_infer` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير_بروك_هوتورد` | `funasr_onnx.paraformer_bin.ContextualParaformer.proc_hotword` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير_ديكود` | `funasr_onnx.paraformer_bin.ContextualParaformer.decode` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير_ديكود_واحد` | `funasr_onnx.paraformer_bin.ContextualParaformer.decode_one` | دالة |
| `فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير_يب_ينفير` | `funasr_onnx.paraformer_bin.ContextualParaformer.eb_infer` | دالة |
| `فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير` | `funasr_onnx.paraformer_online_bin.Paraformer` | دالة |
| `فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_أضف_وفيرلاب_مقطع` | `funasr_onnx.paraformer_online_bin.Paraformer.add_overlap_chunk` | دالة |
| `فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_بريبار_ذاكرة_مؤقتة` | `funasr_onnx.paraformer_online_bin.Paraformer.prepare_cache` | دالة |
| `فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_حمّل_بيانات` | `funasr_onnx.paraformer_online_bin.Paraformer.load_data` | دالة |
| `فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_ديكود` | `funasr_onnx.paraformer_online_bin.Paraformer.decode` | دالة |
| `فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_ديكود_واحد` | `funasr_onnx.paraformer_online_bin.Paraformer.decode_one` | دالة |
| `فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_سيف_سيرتش` | `funasr_onnx.paraformer_online_bin.Paraformer.cif_search` | دالة |
| `فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_يكستراكت_فيت` | `funasr_onnx.paraformer_online_bin.Paraformer.extract_feat` | دالة |
| `فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_ينفير` | `funasr_onnx.paraformer_online_bin.Paraformer.infer` | دالة |
| `فوناسر_أونكس_بونك_بين_CT_ترانسفورمير` | `funasr_onnx.punc_bin.CT_Transformer` | دالة |
| `فوناسر_أونكس_بونك_بين_CT_ترانسفورمير_فاد_ريلتيم` | `funasr_onnx.punc_bin.CT_Transformer_VadRealtime` | دالة |
| `فوناسر_أونكس_بونك_بين_CT_ترانسفورمير_فاد_ريلتيم_فاد_ماسك` | `funasr_onnx.punc_bin.CT_Transformer_VadRealtime.vad_mask` | دالة |
| `فوناسر_أونكس_بونك_بين_CT_ترانسفورمير_فاد_ريلتيم_ينفير` | `funasr_onnx.punc_bin.CT_Transformer_VadRealtime.infer` | دالة |
| `فوناسر_أونكس_بونك_بين_CT_ترانسفورمير_ينفير` | `funasr_onnx.punc_bin.CT_Transformer.infer` | دالة |
| `فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال` | `funasr_onnx.sensevoice_bin.SenseVoiceSmall` | دالة |
| `فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال_اقرأ_تاجس` | `funasr_onnx.sensevoice_bin.SenseVoiceSmall.read_tags` | دالة |
| `فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال_حشو_فيتس` | `funasr_onnx.sensevoice_bin.SenseVoiceSmall.pad_feats` | دالة |
| `فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال_حمّل_بيانات` | `funasr_onnx.sensevoice_bin.SenseVoiceSmall.load_data` | دالة |
| `فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال_يكستراكت_فيت` | `funasr_onnx.sensevoice_bin.SenseVoiceSmall.extract_feat` | دالة |
| `فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال_ينفير` | `funasr_onnx.sensevoice_bin.SenseVoiceSmall.infer` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد` | `funasr_onnx.vad_bin.Fsmn_vad` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_بريبار_ذاكرة_مؤقتة` | `funasr_onnx.vad_bin.Fsmn_vad.prepare_cache` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_حشو_فيتس` | `funasr_onnx.vad_bin.Fsmn_vad.pad_feats` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_حمّل_بيانات` | `funasr_onnx.vad_bin.Fsmn_vad.load_data` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين` | `funasr_onnx.vad_bin.Fsmn_vad_online` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين_بريبار_ذاكرة_مؤقتة` | `funasr_onnx.vad_bin.Fsmn_vad_online.prepare_cache` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين_حشو_فيتس` | `funasr_onnx.vad_bin.Fsmn_vad_online.pad_feats` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين_حمّل_بيانات` | `funasr_onnx.vad_bin.Fsmn_vad_online.load_data` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين_يكستراكت_فيت` | `funasr_onnx.vad_bin.Fsmn_vad_online.extract_feat` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين_ينفير` | `funasr_onnx.vad_bin.Fsmn_vad_online.infer` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_يكستراكت_فيت` | `funasr_onnx.vad_bin.Fsmn_vad.extract_feat` | دالة |
| `فوناسر_أونكس_فاد_بين_فسمن_فاد_ينفير` | `funasr_onnx.vad_bin.Fsmn_vad.infer` | دالة |
| `فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_ابر_ديسبوس` | `funasr_onnx.utils.postprocess_utils.abbr_dispose` | دالة |
| `فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_ريتش_ترانسكريبتيون_بوستبروسيس` | `funasr_onnx.utils.postprocess_utils.rich_transcription_postprocess` | دالة |
| `فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_سينتينك_بوستبروسيس` | `funasr_onnx.utils.postprocess_utils.sentence_postprocess` | دالة |
| `فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_سينتينك_بوستبروسيس_سينتينسيبيك` | `funasr_onnx.utils.postprocess_utils.sentence_postprocess_sentencepiece` | دالة |
| `فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_فورمات_نص_ف_2` | `funasr_onnx.utils.postprocess_utils.format_str_v2` | دالة |
| `فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_هل_تشينيس` | `funasr_onnx.utils.postprocess_utils.isChinese` | دالة |
| `فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_هل_كل_الفا` | `funasr_onnx.utils.postprocess_utils.isAllAlpha` | دالة |
| `فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_هل_كل_تشينيس` | `funasr_onnx.utils.postprocess_utils.isAllChinese` | دالة |
| `فوناسر_أونكس_وتيلس_تيميستامب_وتيلس_وقت_ستامب_لفر_6_ونكس` | `funasr_onnx.utils.timestamp_utils.time_stamp_lfr6_onnx` | دالة |
| `فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير` | `funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer` | دالة |
| `فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_توكينس_2_نص` | `funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.tokens2text` | دالة |
| `فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_توكينس_2_يدس` | `funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.tokens2ids` | دالة |
| `فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_جلب_فوكاب_حجم` | `funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.get_vocab_size` | دالة |
| `فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_ديكود` | `funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.decode` | دالة |
| `فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_نص_2_توكينس` | `funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.text2tokens` | دالة |
| `فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_يدس_2_توكينس` | `funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.ids2tokens` | دالة |
| `فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_ينكود` | `funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.encode` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_تيست` | `funasr_onnx.utils.frontend.test` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_حمّل_بايتات` | `funasr_onnx.utils.frontend.load_bytes` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_سينوسويدال_بوسيتيون_ينكودير_ونلين` | `funasr_onnx.utils.frontend.SinusoidalPositionEncoderOnline` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_سينوسويدال_بوسيتيون_ينكودير_ونلين_فوروارد` | `funasr_onnx.utils.frontend.SinusoidalPositionEncoderOnline.forward` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_سينوسويدال_بوسيتيون_ينكودير_ونلين_ينكود` | `funasr_onnx.utils.frontend.SinusoidalPositionEncoderOnline.encode` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند` | `funasr_onnx.utils.frontend.WavFrontend` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ابلي_كمفن` | `funasr_onnx.utils.frontend.WavFrontend.apply_cmvn` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ابلي_لفر` | `funasr_onnx.utils.frontend.WavFrontend.apply_lfr` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ريسيت_ستاتوس` | `funasr_onnx.utils.frontend.WavFrontend.reset_status` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_فبانك` | `funasr_onnx.utils.frontend.WavFrontend.fbank` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_فبانك_ونلين` | `funasr_onnx.utils.frontend.WavFrontend.fbank_online` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_لفر_كمفن` | `funasr_onnx.utils.frontend.WavFrontend.lfr_cmvn` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين` | `funasr_onnx.utils.frontend.WavFrontendOnline` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_ابلي_لفر` | `funasr_onnx.utils.frontend.WavFrontendOnline.apply_lfr` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_جلب_فبانك` | `funasr_onnx.utils.frontend.WavFrontendOnline.get_fbank` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_جلب_وافيفورمس` | `funasr_onnx.utils.frontend.WavFrontendOnline.get_waveforms` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_ذاكرة_مؤقتة_ريسيت` | `funasr_onnx.utils.frontend.WavFrontendOnline.cache_reset` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_فبانك` | `funasr_onnx.utils.frontend.WavFrontendOnline.fbank` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_كومبوت_فرام_نوم` | `funasr_onnx.utils.frontend.WavFrontendOnline.compute_frame_num` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_لفر_كمفن` | `funasr_onnx.utils.frontend.WavFrontendOnline.lfr_cmvn` | دالة |
| `فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_يكستراكت_فبانك` | `funasr_onnx.utils.frontend.WavFrontendOnline.extract_fbank` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_ONNX_رونتيم_خطأ` | `funasr_onnx.utils.utils.ONNXRuntimeError` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_اربط_تشينيس_اند_ينجليش` | `funasr_onnx.utils.utils.join_chinese_and_english` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_اقرأ_يامل` | `funasr_onnx.utils.utils.read_yaml` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_توكين_ID_كونفيرتير` | `funasr_onnx.utils.utils.TokenIDConverter` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_توكين_ID_كونفيرتير_توكينس_2_يدس` | `funasr_onnx.utils.utils.TokenIDConverter.tokens2ids` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_توكين_ID_كونفيرتير_جلب_نوم_فوكابولاري_حجم` | `funasr_onnx.utils.utils.TokenIDConverter.get_num_vocabulary_size` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_توكين_ID_كونفيرتير_خطأ` | `funasr_onnx.utils.utils.TokenIDConverterError` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_توكين_ID_كونفيرتير_يدس_2_توكينس` | `funasr_onnx.utils.utils.TokenIDConverter.ids2tokens` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_حرف_توكينيزير` | `funasr_onnx.utils.utils.CharTokenizer` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_حرف_توكينيزير_توكينس_2_نص` | `funasr_onnx.utils.utils.CharTokenizer.tokens2text` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_حرف_توكينيزير_حمّل_سيمبولس` | `funasr_onnx.utils.utils.CharTokenizer.load_symbols` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_حرف_توكينيزير_نص_2_توكينس` | `funasr_onnx.utils.utils.CharTokenizer.text2tokens` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_حشو_قائمة` | `funasr_onnx.utils.utils.pad_list` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_قسّم_إلى_ميني_سينتينك` | `funasr_onnx.utils.utils.split_to_mini_sentence` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_كود_ميكس_قسّم_كلمات` | `funasr_onnx.utils.utils.code_mix_split_words` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_كود_ميكس_قسّم_كلمات_جيبا` | `funasr_onnx.utils.utils.code_mix_split_words_jieba` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_هل_ينجليش` | `funasr_onnx.utils.utils.isEnglish` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_هيبوثيسيس` | `funasr_onnx.utils.utils.Hypothesis` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_هيبوثيسيس_اسديكت` | `funasr_onnx.utils.utils.Hypothesis.asdict` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_ورت_ينفير_سيسيون` | `funasr_onnx.utils.utils.OrtInferSession` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_ورت_ينفير_سيسيون_جلب_اوتبوت_ناميس` | `funasr_onnx.utils.utils.OrtInferSession.get_output_names` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_ورت_ينفير_سيسيون_جلب_تشاراكتير_قائمة` | `funasr_onnx.utils.utils.OrtInferSession.get_character_list` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_ورت_ينفير_سيسيون_جلب_ينبوت_ناميس` | `funasr_onnx.utils.utils.OrtInferSession.get_input_names` | دالة |
| `فوناسر_أونكس_وتيلس_وتيلس_ورت_ينفير_سيسيون_هاف_مفتاح` | `funasr_onnx.utils.utils.OrtInferSession.have_key` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_سبيتش_بوف_ويث_دو` | `funasr_onnx.utils.e2e_vad.E2EVadSpeechBufWithDoa` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_سبيتش_بوف_ويث_دو_ريسيت` | `funasr_onnx.utils.e2e_vad.E2EVadSpeechBufWithDoa.Reset` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_فرام_بروب` | `funasr_onnx.utils.e2e_vad.E2EVadFrameProb` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل` | `funasr_onnx.utils.e2e_vad.E2EVadModel` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_اسحب_بيانات_إلى_اوتبوت_بوف` | `funasr_onnx.utils.e2e_vad.E2EVadModel.PopDataToOutputBuf` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_اسحب_بيانات_بوف_تيل_فرام` | `funasr_onnx.utils.e2e_vad.E2EVadModel.PopDataBufTillFrame` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_جلب_فرام_حالة` | `funasr_onnx.utils.e2e_vad.E2EVadModel.GetFrameState` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_جلب_لاتينسي` | `funasr_onnx.utils.e2e_vad.E2EVadModel.GetLatency` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_ديتيكت_آخر_فراميس` | `funasr_onnx.utils.e2e_vad.E2EVadModel.DetectLastFrames` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_ديتيكت_كومون_فراميس` | `funasr_onnx.utils.e2e_vad.E2EVadModel.DetectCommonFrames` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_ديتيكت_واحد_فرام` | `funasr_onnx.utils.e2e_vad.E2EVadModel.DetectOneFrame` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_ريسيت_ديتيكتيون` | `funasr_onnx.utils.e2e_vad.E2EVadModel.ResetDetection` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_عند_سيلينك_ديتيكتيد` | `funasr_onnx.utils.e2e_vad.E2EVadModel.OnSilenceDetected` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_عند_فويك_بدء` | `funasr_onnx.utils.e2e_vad.E2EVadModel.OnVoiceStart` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_عند_فويك_ديتيكتيد` | `funasr_onnx.utils.e2e_vad.E2EVadModel.OnVoiceDetected` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_عند_فويك_نهاية` | `funasr_onnx.utils.e2e_vad.E2EVadModel.OnVoiceEnd` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_كل_ريسيت_ديتيكتيون` | `funasr_onnx.utils.e2e_vad.E2EVadModel.AllResetDetection` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_كومبوت_ديسيبيل` | `funasr_onnx.utils.e2e_vad.E2EVadModel.ComputeDecibel` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_كومبوت_سكوريس` | `funasr_onnx.utils.e2e_vad.E2EVadModel.ComputeScores` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_لاتينسي_فرم_نوم_عند_بدء_بوينت` | `funasr_onnx.utils.e2e_vad.E2EVadModel.LatencyFrmNumAtStartPoint` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_ميب_عند_فويك_نهاية_يف_آخر_فرام` | `funasr_onnx.utils.e2e_vad.E2EVadModel.MaybeOnVoiceEndIfLastFrame` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_VADX_خيارات` | `funasr_onnx.utils.e2e_vad.VADXOptions` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_اوديو_تشانج_حالة` | `funasr_onnx.utils.e2e_vad.AudioChangeState` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_فاد_حالة_ماتشين` | `funasr_onnx.utils.e2e_vad.VadStateMachine` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_فاد_ديتيكت_نمط` | `funasr_onnx.utils.e2e_vad.VadDetectMode` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_فرام_حالة` | `funasr_onnx.utils.e2e_vad.FrameState` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_نافذة_ديتيكتور` | `funasr_onnx.utils.e2e_vad.WindowDetector` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_نافذة_ديتيكتور_جلب_وين_حجم` | `funasr_onnx.utils.e2e_vad.WindowDetector.GetWinSize` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_نافذة_ديتيكتور_ديتيكت_واحد_فرام` | `funasr_onnx.utils.e2e_vad.WindowDetector.DetectOneFrame` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_نافذة_ديتيكتور_ريسيت` | `funasr_onnx.utils.e2e_vad.WindowDetector.Reset` | دالة |
| `فوناسر_أونكس_وتيلس_ي_2_ي_فاد_نافذة_ديتيكتور_فرام_حجم_مس` | `funasr_onnx.utils.e2e_vad.WindowDetector.FrameSizeMs` | دالة |
