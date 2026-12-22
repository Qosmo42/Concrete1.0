"""مولّد تلقائياً — مكتبة funasr_onnx لـ APL.

مكتبة funasr_onnx للغة APL.

كل الأسماء وُلّدت آلياً من معرّفات الحزمة الحقيقية funasr_onnx، وتُرجم كل اسم إلى مسار
Python كامل. كل عنصر يشير إلى كائن Python حقيقي في الحزمة.
"""

import re

FUNASR_ONNX_FUNCS = {
    "فوناسر_أونكس_بارافورمير_بين_بارافورمير": "funasr_onnx.paraformer_bin.Paraformer",
    "فوناسر_أونكس_بارافورمير_بين_بارافورمير_بلوت_واف_تيميستامب": "funasr_onnx.paraformer_bin.Paraformer.plot_wave_timestamp",
    "فوناسر_أونكس_بارافورمير_بين_بارافورمير_حشو_فيتس": "funasr_onnx.paraformer_bin.Paraformer.pad_feats",
    "فوناسر_أونكس_بارافورمير_بين_بارافورمير_حمّل_بيانات": "funasr_onnx.paraformer_bin.Paraformer.load_data",
    "فوناسر_أونكس_بارافورمير_بين_بارافورمير_ديكود": "funasr_onnx.paraformer_bin.Paraformer.decode",
    "فوناسر_أونكس_بارافورمير_بين_بارافورمير_ديكود_واحد": "funasr_onnx.paraformer_bin.Paraformer.decode_one",
    "فوناسر_أونكس_بارافورمير_بين_بارافورمير_يكستراكت_فيت": "funasr_onnx.paraformer_bin.Paraformer.extract_feat",
    "فوناسر_أونكس_بارافورمير_بين_بارافورمير_ينفير": "funasr_onnx.paraformer_bin.Paraformer.infer",
    "فوناسر_أونكس_بارافورمير_بين_سيكو_بارافورمير": "funasr_onnx.paraformer_bin.SeacoParaformer",
    "فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير": "funasr_onnx.paraformer_bin.ContextualParaformer",
    "فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير_ب_ينفير": "funasr_onnx.paraformer_bin.ContextualParaformer.bb_infer",
    "فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير_بروك_هوتورد": "funasr_onnx.paraformer_bin.ContextualParaformer.proc_hotword",
    "فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير_ديكود": "funasr_onnx.paraformer_bin.ContextualParaformer.decode",
    "فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير_ديكود_واحد": "funasr_onnx.paraformer_bin.ContextualParaformer.decode_one",
    "فوناسر_أونكس_بارافورمير_بين_كونتيكستوال_بارافورمير_يب_ينفير": "funasr_onnx.paraformer_bin.ContextualParaformer.eb_infer",
    "فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير": "funasr_onnx.paraformer_online_bin.Paraformer",
    "فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_أضف_وفيرلاب_مقطع": "funasr_onnx.paraformer_online_bin.Paraformer.add_overlap_chunk",
    "فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_بريبار_ذاكرة_مؤقتة": "funasr_onnx.paraformer_online_bin.Paraformer.prepare_cache",
    "فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_حمّل_بيانات": "funasr_onnx.paraformer_online_bin.Paraformer.load_data",
    "فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_ديكود": "funasr_onnx.paraformer_online_bin.Paraformer.decode",
    "فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_ديكود_واحد": "funasr_onnx.paraformer_online_bin.Paraformer.decode_one",
    "فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_سيف_سيرتش": "funasr_onnx.paraformer_online_bin.Paraformer.cif_search",
    "فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_يكستراكت_فيت": "funasr_onnx.paraformer_online_bin.Paraformer.extract_feat",
    "فوناسر_أونكس_بارافورمير_ونلين_بين_بارافورمير_ينفير": "funasr_onnx.paraformer_online_bin.Paraformer.infer",
    "فوناسر_أونكس_بونك_بين_CT_ترانسفورمير": "funasr_onnx.punc_bin.CT_Transformer",
    "فوناسر_أونكس_بونك_بين_CT_ترانسفورمير_فاد_ريلتيم": "funasr_onnx.punc_bin.CT_Transformer_VadRealtime",
    "فوناسر_أونكس_بونك_بين_CT_ترانسفورمير_فاد_ريلتيم_فاد_ماسك": "funasr_onnx.punc_bin.CT_Transformer_VadRealtime.vad_mask",
    "فوناسر_أونكس_بونك_بين_CT_ترانسفورمير_فاد_ريلتيم_ينفير": "funasr_onnx.punc_bin.CT_Transformer_VadRealtime.infer",
    "فوناسر_أونكس_بونك_بين_CT_ترانسفورمير_ينفير": "funasr_onnx.punc_bin.CT_Transformer.infer",
    "فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال": "funasr_onnx.sensevoice_bin.SenseVoiceSmall",
    "فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال_اقرأ_تاجس": "funasr_onnx.sensevoice_bin.SenseVoiceSmall.read_tags",
    "فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال_حشو_فيتس": "funasr_onnx.sensevoice_bin.SenseVoiceSmall.pad_feats",
    "فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال_حمّل_بيانات": "funasr_onnx.sensevoice_bin.SenseVoiceSmall.load_data",
    "فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال_يكستراكت_فيت": "funasr_onnx.sensevoice_bin.SenseVoiceSmall.extract_feat",
    "فوناسر_أونكس_سينسيفويك_بين_سينس_فويك_سمال_ينفير": "funasr_onnx.sensevoice_bin.SenseVoiceSmall.infer",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد": "funasr_onnx.vad_bin.Fsmn_vad",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_بريبار_ذاكرة_مؤقتة": "funasr_onnx.vad_bin.Fsmn_vad.prepare_cache",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_حشو_فيتس": "funasr_onnx.vad_bin.Fsmn_vad.pad_feats",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_حمّل_بيانات": "funasr_onnx.vad_bin.Fsmn_vad.load_data",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين": "funasr_onnx.vad_bin.Fsmn_vad_online",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين_بريبار_ذاكرة_مؤقتة": "funasr_onnx.vad_bin.Fsmn_vad_online.prepare_cache",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين_حشو_فيتس": "funasr_onnx.vad_bin.Fsmn_vad_online.pad_feats",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين_حمّل_بيانات": "funasr_onnx.vad_bin.Fsmn_vad_online.load_data",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين_يكستراكت_فيت": "funasr_onnx.vad_bin.Fsmn_vad_online.extract_feat",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_ونلين_ينفير": "funasr_onnx.vad_bin.Fsmn_vad_online.infer",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_يكستراكت_فيت": "funasr_onnx.vad_bin.Fsmn_vad.extract_feat",
    "فوناسر_أونكس_فاد_بين_فسمن_فاد_ينفير": "funasr_onnx.vad_bin.Fsmn_vad.infer",
    "فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_ابر_ديسبوس": "funasr_onnx.utils.postprocess_utils.abbr_dispose",
    "فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_ريتش_ترانسكريبتيون_بوستبروسيس": "funasr_onnx.utils.postprocess_utils.rich_transcription_postprocess",
    "فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_سينتينك_بوستبروسيس": "funasr_onnx.utils.postprocess_utils.sentence_postprocess",
    "فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_سينتينك_بوستبروسيس_سينتينسيبيك": "funasr_onnx.utils.postprocess_utils.sentence_postprocess_sentencepiece",
    "فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_فورمات_نص_ف_2": "funasr_onnx.utils.postprocess_utils.format_str_v2",
    "فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_هل_تشينيس": "funasr_onnx.utils.postprocess_utils.isChinese",
    "فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_هل_كل_الفا": "funasr_onnx.utils.postprocess_utils.isAllAlpha",
    "فوناسر_أونكس_وتيلس_بوستبروسيس_وتيلس_هل_كل_تشينيس": "funasr_onnx.utils.postprocess_utils.isAllChinese",
    "فوناسر_أونكس_وتيلس_تيميستامب_وتيلس_وقت_ستامب_لفر_6_ونكس": "funasr_onnx.utils.timestamp_utils.time_stamp_lfr6_onnx",
    "فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير": "funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer",
    "فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_توكينس_2_نص": "funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.tokens2text",
    "فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_توكينس_2_يدس": "funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.tokens2ids",
    "فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_جلب_فوكاب_حجم": "funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.get_vocab_size",
    "فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_ديكود": "funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.decode",
    "فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_نص_2_توكينس": "funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.text2tokens",
    "فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_يدس_2_توكينس": "funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.ids2tokens",
    "فوناسر_أونكس_وتيلس_سينتينسيبيك_توكينيزير_سينتينسيبيسيس_توكينيزير_ينكود": "funasr_onnx.utils.sentencepiece_tokenizer.SentencepiecesTokenizer.encode",
    "فوناسر_أونكس_وتيلس_فرونتيند_تيست": "funasr_onnx.utils.frontend.test",
    "فوناسر_أونكس_وتيلس_فرونتيند_حمّل_بايتات": "funasr_onnx.utils.frontend.load_bytes",
    "فوناسر_أونكس_وتيلس_فرونتيند_سينوسويدال_بوسيتيون_ينكودير_ونلين": "funasr_onnx.utils.frontend.SinusoidalPositionEncoderOnline",
    "فوناسر_أونكس_وتيلس_فرونتيند_سينوسويدال_بوسيتيون_ينكودير_ونلين_فوروارد": "funasr_onnx.utils.frontend.SinusoidalPositionEncoderOnline.forward",
    "فوناسر_أونكس_وتيلس_فرونتيند_سينوسويدال_بوسيتيون_ينكودير_ونلين_ينكود": "funasr_onnx.utils.frontend.SinusoidalPositionEncoderOnline.encode",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند": "funasr_onnx.utils.frontend.WavFrontend",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ابلي_كمفن": "funasr_onnx.utils.frontend.WavFrontend.apply_cmvn",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ابلي_لفر": "funasr_onnx.utils.frontend.WavFrontend.apply_lfr",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ريسيت_ستاتوس": "funasr_onnx.utils.frontend.WavFrontend.reset_status",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_فبانك": "funasr_onnx.utils.frontend.WavFrontend.fbank",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_فبانك_ونلين": "funasr_onnx.utils.frontend.WavFrontend.fbank_online",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_لفر_كمفن": "funasr_onnx.utils.frontend.WavFrontend.lfr_cmvn",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين": "funasr_onnx.utils.frontend.WavFrontendOnline",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_ابلي_لفر": "funasr_onnx.utils.frontend.WavFrontendOnline.apply_lfr",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_جلب_فبانك": "funasr_onnx.utils.frontend.WavFrontendOnline.get_fbank",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_جلب_وافيفورمس": "funasr_onnx.utils.frontend.WavFrontendOnline.get_waveforms",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_ذاكرة_مؤقتة_ريسيت": "funasr_onnx.utils.frontend.WavFrontendOnline.cache_reset",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_فبانك": "funasr_onnx.utils.frontend.WavFrontendOnline.fbank",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_كومبوت_فرام_نوم": "funasr_onnx.utils.frontend.WavFrontendOnline.compute_frame_num",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_لفر_كمفن": "funasr_onnx.utils.frontend.WavFrontendOnline.lfr_cmvn",
    "فوناسر_أونكس_وتيلس_فرونتيند_واف_فرونتيند_ونلين_يكستراكت_فبانك": "funasr_onnx.utils.frontend.WavFrontendOnline.extract_fbank",
    "فوناسر_أونكس_وتيلس_وتيلس_ONNX_رونتيم_خطأ": "funasr_onnx.utils.utils.ONNXRuntimeError",
    "فوناسر_أونكس_وتيلس_وتيلس_اربط_تشينيس_اند_ينجليش": "funasr_onnx.utils.utils.join_chinese_and_english",
    "فوناسر_أونكس_وتيلس_وتيلس_اقرأ_يامل": "funasr_onnx.utils.utils.read_yaml",
    "فوناسر_أونكس_وتيلس_وتيلس_توكين_ID_كونفيرتير": "funasr_onnx.utils.utils.TokenIDConverter",
    "فوناسر_أونكس_وتيلس_وتيلس_توكين_ID_كونفيرتير_توكينس_2_يدس": "funasr_onnx.utils.utils.TokenIDConverter.tokens2ids",
    "فوناسر_أونكس_وتيلس_وتيلس_توكين_ID_كونفيرتير_جلب_نوم_فوكابولاري_حجم": "funasr_onnx.utils.utils.TokenIDConverter.get_num_vocabulary_size",
    "فوناسر_أونكس_وتيلس_وتيلس_توكين_ID_كونفيرتير_خطأ": "funasr_onnx.utils.utils.TokenIDConverterError",
    "فوناسر_أونكس_وتيلس_وتيلس_توكين_ID_كونفيرتير_يدس_2_توكينس": "funasr_onnx.utils.utils.TokenIDConverter.ids2tokens",
    "فوناسر_أونكس_وتيلس_وتيلس_حرف_توكينيزير": "funasr_onnx.utils.utils.CharTokenizer",
    "فوناسر_أونكس_وتيلس_وتيلس_حرف_توكينيزير_توكينس_2_نص": "funasr_onnx.utils.utils.CharTokenizer.tokens2text",
    "فوناسر_أونكس_وتيلس_وتيلس_حرف_توكينيزير_حمّل_سيمبولس": "funasr_onnx.utils.utils.CharTokenizer.load_symbols",
    "فوناسر_أونكس_وتيلس_وتيلس_حرف_توكينيزير_نص_2_توكينس": "funasr_onnx.utils.utils.CharTokenizer.text2tokens",
    "فوناسر_أونكس_وتيلس_وتيلس_حشو_قائمة": "funasr_onnx.utils.utils.pad_list",
    "فوناسر_أونكس_وتيلس_وتيلس_قسّم_إلى_ميني_سينتينك": "funasr_onnx.utils.utils.split_to_mini_sentence",
    "فوناسر_أونكس_وتيلس_وتيلس_كود_ميكس_قسّم_كلمات": "funasr_onnx.utils.utils.code_mix_split_words",
    "فوناسر_أونكس_وتيلس_وتيلس_كود_ميكس_قسّم_كلمات_جيبا": "funasr_onnx.utils.utils.code_mix_split_words_jieba",
    "فوناسر_أونكس_وتيلس_وتيلس_هل_ينجليش": "funasr_onnx.utils.utils.isEnglish",
    "فوناسر_أونكس_وتيلس_وتيلس_هيبوثيسيس": "funasr_onnx.utils.utils.Hypothesis",
    "فوناسر_أونكس_وتيلس_وتيلس_هيبوثيسيس_اسديكت": "funasr_onnx.utils.utils.Hypothesis.asdict",
    "فوناسر_أونكس_وتيلس_وتيلس_ورت_ينفير_سيسيون": "funasr_onnx.utils.utils.OrtInferSession",
    "فوناسر_أونكس_وتيلس_وتيلس_ورت_ينفير_سيسيون_جلب_اوتبوت_ناميس": "funasr_onnx.utils.utils.OrtInferSession.get_output_names",
    "فوناسر_أونكس_وتيلس_وتيلس_ورت_ينفير_سيسيون_جلب_تشاراكتير_قائمة": "funasr_onnx.utils.utils.OrtInferSession.get_character_list",
    "فوناسر_أونكس_وتيلس_وتيلس_ورت_ينفير_سيسيون_جلب_ينبوت_ناميس": "funasr_onnx.utils.utils.OrtInferSession.get_input_names",
    "فوناسر_أونكس_وتيلس_وتيلس_ورت_ينفير_سيسيون_هاف_مفتاح": "funasr_onnx.utils.utils.OrtInferSession.have_key",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_سبيتش_بوف_ويث_دو": "funasr_onnx.utils.e2e_vad.E2EVadSpeechBufWithDoa",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_سبيتش_بوف_ويث_دو_ريسيت": "funasr_onnx.utils.e2e_vad.E2EVadSpeechBufWithDoa.Reset",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_فرام_بروب": "funasr_onnx.utils.e2e_vad.E2EVadFrameProb",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل": "funasr_onnx.utils.e2e_vad.E2EVadModel",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_اسحب_بيانات_إلى_اوتبوت_بوف": "funasr_onnx.utils.e2e_vad.E2EVadModel.PopDataToOutputBuf",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_اسحب_بيانات_بوف_تيل_فرام": "funasr_onnx.utils.e2e_vad.E2EVadModel.PopDataBufTillFrame",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_جلب_فرام_حالة": "funasr_onnx.utils.e2e_vad.E2EVadModel.GetFrameState",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_جلب_لاتينسي": "funasr_onnx.utils.e2e_vad.E2EVadModel.GetLatency",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_ديتيكت_آخر_فراميس": "funasr_onnx.utils.e2e_vad.E2EVadModel.DetectLastFrames",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_ديتيكت_كومون_فراميس": "funasr_onnx.utils.e2e_vad.E2EVadModel.DetectCommonFrames",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_ديتيكت_واحد_فرام": "funasr_onnx.utils.e2e_vad.E2EVadModel.DetectOneFrame",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_ريسيت_ديتيكتيون": "funasr_onnx.utils.e2e_vad.E2EVadModel.ResetDetection",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_عند_سيلينك_ديتيكتيد": "funasr_onnx.utils.e2e_vad.E2EVadModel.OnSilenceDetected",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_عند_فويك_بدء": "funasr_onnx.utils.e2e_vad.E2EVadModel.OnVoiceStart",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_عند_فويك_ديتيكتيد": "funasr_onnx.utils.e2e_vad.E2EVadModel.OnVoiceDetected",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_عند_فويك_نهاية": "funasr_onnx.utils.e2e_vad.E2EVadModel.OnVoiceEnd",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_كل_ريسيت_ديتيكتيون": "funasr_onnx.utils.e2e_vad.E2EVadModel.AllResetDetection",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_كومبوت_ديسيبيل": "funasr_onnx.utils.e2e_vad.E2EVadModel.ComputeDecibel",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_كومبوت_سكوريس": "funasr_onnx.utils.e2e_vad.E2EVadModel.ComputeScores",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_لاتينسي_فرم_نوم_عند_بدء_بوينت": "funasr_onnx.utils.e2e_vad.E2EVadModel.LatencyFrmNumAtStartPoint",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_E_2_E_فاد_موديل_ميب_عند_فويك_نهاية_يف_آخر_فرام": "funasr_onnx.utils.e2e_vad.E2EVadModel.MaybeOnVoiceEndIfLastFrame",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_VADX_خيارات": "funasr_onnx.utils.e2e_vad.VADXOptions",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_اوديو_تشانج_حالة": "funasr_onnx.utils.e2e_vad.AudioChangeState",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_فاد_حالة_ماتشين": "funasr_onnx.utils.e2e_vad.VadStateMachine",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_فاد_ديتيكت_نمط": "funasr_onnx.utils.e2e_vad.VadDetectMode",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_فرام_حالة": "funasr_onnx.utils.e2e_vad.FrameState",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_نافذة_ديتيكتور": "funasr_onnx.utils.e2e_vad.WindowDetector",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_نافذة_ديتيكتور_جلب_وين_حجم": "funasr_onnx.utils.e2e_vad.WindowDetector.GetWinSize",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_نافذة_ديتيكتور_ديتيكت_واحد_فرام": "funasr_onnx.utils.e2e_vad.WindowDetector.DetectOneFrame",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_نافذة_ديتيكتور_ريسيت": "funasr_onnx.utils.e2e_vad.WindowDetector.Reset",
    "فوناسر_أونكس_وتيلس_ي_2_ي_فاد_نافذة_ديتيكتور_فرام_حجم_مس": "funasr_onnx.utils.e2e_vad.WindowDetector.FrameSizeMs",
}

FUNASR_ONNX_CONSTS = {
}

IMPORT_MODULES = ['funasr_onnx', 'funasr_onnx.paraformer_bin', 'funasr_onnx.paraformer_online_bin', 'funasr_onnx.punc_bin', 'funasr_onnx.sensevoice_bin', 'funasr_onnx.utils.e2e_vad', 'funasr_onnx.utils.frontend', 'funasr_onnx.utils.postprocess_utils', 'funasr_onnx.utils.sentencepiece_tokenizer', 'funasr_onnx.utils.timestamp_utils', 'funasr_onnx.utils.utils', 'funasr_onnx.vad_bin']
IMPORT_CHECK = r"(?<![\w.])(?:funasr_onnx)\."
IMPORT_STATEMENT = "import " + ", ".join(IMPORT_MODULES)

FUNASR_ONNX_HELP = [
    "# funasr_onnx - مكتبة funasr_onnx للغة APL",
]

_FUNASR_ONNX_TOKEN = re.compile(
    r"(?P<dot>\.)?"
    r"(?P<word>(?!\d)[\w\u064B-\u065F\u0670]+)"
    r"(?P<open>\s*\()?"
)

USER_NAMES = set()


def _funasr_onnx_replace(match):
    dot = match.group("dot")
    word = match.group("word")
    open_paren = match.group("open")
    if word in USER_NAMES:
        return match.group(0)
    if dot:
        return match.group(0)
    if word in FUNASR_ONNX_CONSTS:
        return FUNASR_ONNX_CONSTS[word]
    if word in FUNASR_ONNX_FUNCS:
        return FUNASR_ONNX_FUNCS[word] + (open_paren or "")
    return match.group(0)


def FUNASR_ONNX_SUBSTITUTE(text):
    """يترجم كلمات المكتبة في نص واحد ويُرجع المترجم."""
    if not text:
        return text
    return _FUNASR_ONNX_TOKEN.sub(_funasr_onnx_replace, text)
