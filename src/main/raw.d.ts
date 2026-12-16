// Import `?raw` do Vite: o conteúdo do arquivo como texto, embutido no bundle.
declare module '*?raw' {
  const content: string
  export default content
}
