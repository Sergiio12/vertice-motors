# Generación del informe PDF

- **Fuente editable:** `docs/informe-funcionalidades-cliente.md`
- **Portada y composición:** `docs/pdf/informe-funcionalidades-cliente.print.md` (generado a partir de la fuente, no editar a mano)
- **Hoja de estilo:** `docs/pdf/vertice-report.css`
- **Configuración de impresión:** `docs/pdf/md-to-pdf.config.js`
- **Salida:** `docs/informe-funcionalidades-cliente.pdf`

## Regenerar

```bash
npx -y md-to-pdf docs/pdf/informe-funcionalidades-cliente.print.md --config-file docs/pdf/md-to-pdf.config.js
```

El PDF se genera en A4, con portada, tablas, numeración de páginas y marcadores de navegación. La portada se compone a partir del encabezado del informe; si cambia la fuente, vuelve a generarse `informe-funcionalidades-cliente.print.md` antes de ejecutar el comando.
