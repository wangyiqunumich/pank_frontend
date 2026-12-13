<template>
  <a class="genome-source" :class="{ reference }" :href="href" target="_blank" rel="noopener noreferrer">
    <svg v-if="!reference" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24">
      <ellipse cx="12" cy="5" rx="9" ry="3"/>
      <path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0"/>
    </svg>
    <span><slot/></span>
    <svg v-if="href" aria-hidden="true" width="12" height="12" viewBox="0 0 24 24">
      <path d="M14 3h7v7M21 3 10 14M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>
    </svg>
  </a>
</template>
<script>
export default {
  props: { href: String, reference: Boolean },
};
</script>
<style scoped>
.genome-source {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  box-sizing: border-box;
  min-height: 24px;
  max-width: 100%;
  padding: 3px 10px 3px 8px;
  border-radius: 999px;
  background: #e3f0f1;
  color: #0f5f5b;
  font-weight: 600; line-height: 16px;
  overflow-wrap: anywhere;
  text-decoration: none;
}
.genome-source.reference {
  background: transparent;
  border: 1px solid #cbd5e1;
  padding-inline: 10px;
  color: #64748b;
}
.genome-source svg {
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.reference svg { color: #94a3b8; }
.genome-source[href]:hover { background: #d2e8e9; color: #0f5f5b; }
.genome-source:focus-visible { outline: 2px solid #0f766e; outline-offset: 2px; }
</style>
