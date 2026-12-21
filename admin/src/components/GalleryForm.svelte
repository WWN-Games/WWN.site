<script lang="ts">
  import type { GalleryItemData, ToastFn } from "../../shared/types";
  import ImagePicker from "./ImagePicker.svelte";
  import LocalizedInput from "./LocalizedInput.svelte";

  interface Props {
    item: GalleryItemData;
    toast: ToastFn;
  }

  const { item = $bindable(), toast }: Props = $props();
</script>

<div class="form-section">
  <div class="form-section__title">Скриншот</div>
  <div class="form-grid form-grid--two">
    <div class="field">
      <label for="gallery-id">ID</label>
      <input
        id="gallery-id"
        value={item.id}
        spellcheck="false"
        placeholder="space-battle (необязательно)"
        oninput={(event) => (item.id = event.currentTarget.value)}
      />
      <span class="field__hint">Можно оставить пустым — id создастся из имени файла при загрузке.</span>
    </div>
    <div class="field">
      <label class="tag-option" style="padding: 30px 0 0">
        <input
          type="checkbox"
          checked={item.wide}
          onchange={(event) => (item.wide = event.currentTarget.checked)}
        />
        <span>Широкая плитка</span>
      </label>
    </div>
  </div>
  <LocalizedInput
    label="Подпись"
    value={item.caption}
    placeholder="Космический бой"
    hint="Необязательно — скриншот можно сохранить без подписи."
  />
</div>

<div class="form-section">
  <div class="form-section__title">Изображение</div>
  <ImagePicker
    kind="gallery"
    id={item.id}
    path={item.image}
    label="Файл скриншота"
    {toast}
    onchange={(path, id) => {
      item.image = path;
      if (id && !item.id.trim()) item.id = id;
    }}
  />
  <p class="field__hint" style="margin-top: 8px"><code>src/assets/img/gallery</code></p>
</div>
