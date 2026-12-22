import {
  BUSINESS_DEFAULTS,
  BUSINESS_TYPES,
  CONTENT_GOALS,
  CONTENT_STYLES,
  DURATION_OPTIONS,
  LANGUAGE_OPTIONS,
  PLATFORMS,
  type BusinessType,
  type GeneratorFormValues,
  type Platform,
} from '../types/studio';

interface ContextFormProps {
  values: GeneratorFormValues;
  onChange: (next: GeneratorFormValues) => void;
  topicLabel?: string;
  topicPlaceholder?: string;
  topicRequired?: boolean;
  compact?: boolean;
}

export function ContextForm({
  values,
  onChange,
  topicLabel = 'Topik / Produk / Brief Konten',
  topicPlaceholder = 'Contoh: Rak bumbu putar stainless untuk dapur sempit, atau brief klien UMKM kopi susu literan...',
  topicRequired = false,
  compact = false,
}: ContextFormProps) {
  function handleBusinessChange(businessType: BusinessType) {
    const preset = BUSINESS_DEFAULTS[businessType];
    onChange({
      ...values,
      ...preset,
      topic: values.topic,
    });
  }

  return (
    <div className="space-y-4">
      <div className={`grid gap-4 ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'}`}>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Jenis Bisnis
          </label>
          <select
            value={values.businessType}
            onChange={(e) => handleBusinessChange(e.target.value as BusinessType)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {BUSINESS_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Platform Utama
          </label>
          <select
            value={values.platform}
            onChange={(e) => onChange({ ...values, platform: e.target.value as Platform })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Bahasa Output
          </label>
          <select
            value={values.language}
            onChange={(e) => onChange({ ...values, language: e.target.value })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {LANGUAGE_OPTIONS.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Durasi Video
          </label>
          <select
            value={values.duration}
            onChange={(e) => onChange({ ...values, duration: e.target.value })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {DURATION_OPTIONS.map((dur) => (
              <option key={dur} value={dur}>
                {dur}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Niche
          </label>
          <input
            type="text"
            value={values.niche}
            onChange={(e) => onChange({ ...values, niche: e.target.value })}
            placeholder="Misalnya: Alat rumah tangga, iklan F&B UMKM, rain ambience"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Target Audiens
          </label>
          <input
            type="text"
            value={values.targetAudience}
            onChange={(e) => onChange({ ...values, targetAudience: e.target.value })}
            placeholder="Siapa penonton utama konten ini?"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Gaya Konten (Tanpa Kamera)
          </label>
          <select
            value={values.contentStyle}
            onChange={(e) => onChange({ ...values, contentStyle: e.target.value })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {CONTENT_STYLES.map((style) => (
              <option key={style} value={style}>
                {style}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Tujuan Konten
          </label>
          <select
            value={values.contentGoal}
            onChange={(e) => onChange({ ...values, contentGoal: e.target.value })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {CONTENT_GOALS.map((goal) => (
              <option key={goal} value={goal}>
                {goal}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-medium text-slate-700">
          {topicLabel}
          {topicRequired && <span className="ml-1 text-red-600">*</span>}
        </label>
        <textarea
          value={values.topic}
          onChange={(e) => onChange({ ...values, topic: e.target.value })}
          rows={3}
          required={topicRequired}
          placeholder={topicPlaceholder}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
        />
      </div>
    </div>
  );
}
