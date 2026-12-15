<script lang="ts">
  import type { NewsItem } from "../../shared/types";
  import LocalizedInput from "./LocalizedInput.svelte";

  interface Props {
    item: NewsItem;
  }

  const { item = $bindable() }: Props = $props();

  const tags = [
    { value: "update", label: "Обновление" },
    { value: "news", label: "Новости" },
  ];

  const linkValues = $derived.by(() => {
    if (typeof item.link === "string") return { ru: item.link, en: "" };
    return { ru: item.link?.ru ?? "", en: item.link?.en ?? "" };
  });

  function setLink(lang: "ru" | "en", value: string): void {
    const next = { ...linkValues, [lang]: value.trim() };
    if (!next.ru && !next.en) {
      item.link = undefined;
    } else if (!next.en || next.en === next.ru) {
      item.link = next.ru || next.en;
    } else {
      item.link = { ru: next.ru || next.en, en: next.en };
    }
  }
</script>

<div class="form-section">
  <div class="form-section__title">Новость</div>
  <div class="form-grid form-grid--four">
    <div class="field">
      <label for="news-id">ID</label>
      <input id="news-id" value={item.id} spellcheck="false" placeholder="wiki-launch" oninput={(event) => (item.id = event.currentTarget.value)} />
    </div>
    <div class="field">
      <label for="news-date">Дата</label>
      <input id="news-date" type="date" value={item.date} oninput={(event) => (item.date = event.currentTarget.value)} />
    </div>
    <div class="field">
      <label for="news-tag">Тег</label>
      <select id="news-tag" value={item.tag} onchange={(event) => (item.tag = event.currentTarget.value as NewsItem["tag"])}>
        {#each tags as tag}
          <option value={tag.value}>{tag.label} · {tag.value}</option>
        {/each}
      </select>
    </div>
    <div class="field">
      <label for="news-order">Порядок</label>
      <input id="news-order" type="number" min="0" value={item.order} oninput={(event) => (item.order = Math.max(0, Math.round(Number(event.currentTarget.value) || 0)))} />
    </div>
  </div>

  <LocalizedInput label="Заголовок" value={item.title} placeholder="Обновление WWN" />
  <LocalizedInput label="Текст" value={item.text} multiline rows={4} placeholder="Короткая новость" />

  <div class="form-grid form-grid--two">
    <div class="field">
      <label for="news-link-ru">Ссылка · RU</label>
      <input
        id="news-link-ru"
        value={linkValues.ru}
        placeholder="https://… или wiki/"
        oninput={(event) => setLink("ru", event.currentTarget.value)}
      />
    </div>
    <div class="field">
      <label for="news-link-en">Ссылка · EN</label>
      <input
        id="news-link-en"
        value={linkValues.en}
        placeholder="Пусто — как в RU"
        oninput={(event) => setLink("en", event.currentTarget.value)}
      />
    </div>
  </div>
  <span class="field__hint">Внешняя ссылка или путь от корня сайта; EN можно задать отдельно.</span>
</div>

<div class="form-section">
  <div class="form-section__title">Показ</div>
  <label class="tag-option" style="padding: 6px 0">
    <input type="checkbox" checked={item.featured} onchange={(event) => (item.featured = event.currentTarget.checked)} />
    <span>Закрепить на главной</span>
  </label>
  <label class="tag-option" style="padding: 6px 0">
    <input type="checkbox" checked={item.draft} onchange={(event) => (item.draft = event.currentTarget.checked)} />
    <span>Черновик — скрыть с сайта</span>
  </label>
</div>
