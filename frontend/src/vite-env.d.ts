/// <reference types="vite/client" />

// Declaraciones de módulos para las hojas de estilo de tipografías importadas de forma
// estática o dinámica (`@fontsource/*/latin-NNN.css`). Vite las resuelve en el empaquetado;
// TypeScript solo necesita saber que existen.
declare module "@fontsource/*/latin-*.css";
declare module "@fontsource/*/*.css";
