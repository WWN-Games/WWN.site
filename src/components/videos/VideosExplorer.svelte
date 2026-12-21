<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import type { VideoItem } from "@/lib/schemas";
  import type { Lang } from "@/lib/site";

  interface Labels {
    watch: string;
    empty: string;
  }

  interface Props {
    lang: Lang;
    items: VideoItem[];
    labels: Labels;
  }

  const { lang, items, labels }: Props = $props();

  const playing = new SvelteSet<string>();

  function play(item: VideoItem): void {
    playing.add(item.id);
  }
</script>

{#if items.length === 0}
  <div class="empty-state"><p>{labels.empty}</p></div>
{:else}
  <div class="catalog-grid">
    {#each items as item (item.id)}
      <article class="catalog-card video-card">
        {#if playing.has(item.id)}
          <div class="catalog-card__media video-card__frame">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${item.youtubeId}?autoplay=1&rel=0`}
              title={item.title[lang]}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowfullscreen
              loading="lazy"
            ></iframe>
          </div>
        {:else}
          <button
            class="catalog-card__media video-card__thumb"
            type="button"
            onclick={() => play(item)}
            aria-label={labels.watch}
          >
            <img
              src={`https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`}
              alt=""
              width="480"
              height="360"
              loading="lazy"
              decoding="async"
            />
            <span class="video-card__play" aria-hidden="true">▶</span>
          </button>
        {/if}
        <h2 class="catalog-card__title">{item.title[lang]}</h2>
        <div class="catalog-card__footer">
          <a class="video-card__link" href={`https://www.youtube.com/watch?v=${item.youtubeId}`} target="_blank" rel="noopener">
            {labels.watch}
          </a>
        </div>
      </article>
    {/each}
  </div>
{/if}

<style>
  .video-card__thumb,
  .video-card__frame {
    padding: 0;
    border: 0;
    width: 100%;
  }
  .video-card__frame iframe {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
  }
  .video-card__play {
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    padding-left: 4px;
    font-size: 20px;
    color: #fff;
    background: rgba(6, 8, 22, 0.76);
    border: 1px solid rgba(var(--cyan-rgb), 0.5);
    border-radius: var(--radius-3);
    backdrop-filter: blur(8px);
    transform: translate(-50%, -50%);
    transition:
      transform 0.2s var(--ease-out),
      background 0.2s;
  }
  .video-card__thumb:hover .video-card__play {
    background: rgba(var(--cyan-rgb), 0.3);
    transform: translate(-50%, -50%) scale(1.06);
  }
  .video-card__link {
    color: var(--cyan);
    font-size: var(--text-base);
  }
</style>
