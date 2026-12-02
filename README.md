# Ropería — Fundación Manos Abiertas

Aplicación web instalable (**PWA**) diseñada con la estética oficial de **[manosabiertas.org.ar](https://manosabiertas.org.ar)** (azul `#273576`, rojo solidario `#D5352C`, tipografía **Rubik** e isotipo de las manos y el corazón) para el control de entregas de ropa de los miércoles en el área de **Ropería**.

Funciona tanto en **celular (Android / iPhone)** como en **computadora**, sin necesidad de instalar programas adicionales.

---

## Funcionalidades principales

- **Ingreso por usuario y contraseña:** cada voluntario/a crea su cuenta e ingresa con su nombre para que quede registrado quién cargó cada entrega.
- **6 prendas exclusivas con dibujos ilustrados:**
  1. **Remeras**
  2. **Pantalones**
  3. **Medias**
  4. **Ropa interior**
  5. **Zapatillas**
  6. **Abrigo**
- **Padrón de personas (~60+ por miércoles):** búsqueda instantánea por nombre o DNI, alta rápida en el momento, indicador visual de quién ya recibió ropa ese día e historial completo por persona.
- **Reportes y descarga en PDF:** totales por tipo de prenda y tabla detallada por **Día**, **Semana**, **Mes** o **Rango personalizado** (con descarga directa en PDF y respaldo de impresión PDF sin conexión).
- **Dos modos de guardado:**
  - **Modo Local (listo para usar ya mismo):** guarda en el dispositivo y permite exportar/importar copias de seguridad `.json`.
  - **Modo Nube Gratuita (Supabase):** sincroniza en tiempo real todos los celulares del equipo de Ropería gratis.

---

## 1. Cómo probarla ahora en tu computadora

Hacé doble clic en el archivo **`index.html`** dentro de esta carpeta. Se abrirá en tu navegador lista para crear tu usuario y probar todo.

---

## 2. Cómo compartirla para instalarla con ícono en el celular

Para que el celular permita instalarla con su **ícono oficial en la pantalla de inicio** (como cualquier app de Play Store / App Store), solo hay que publicarla gratis en un enlace HTTPS (toma menos de 1 minuto):

1. Entrá a **[app.netlify.com/drop](https://app.netlify.com/drop)** (gratis).
2. Arrastrá toda la carpeta `roperia-manos-abiertas` adentro de la página.
3. Netlify te dará un enlace (ej. `https://roperia-manos-abiertas.netlify.app`).
4. Compartí ese enlace por WhatsApp al personal de Ropería:
   - **Android (Chrome):** al abrir el enlace, tocá el botón **"Instalar"** (o menú `⋮` → *Instalar aplicación*).
   - **iPhone (Safari):** tocá **Compartir** → *Agregar a inicio*.

---

## 3. Cómo activar la nube gratuita compartida (Supabase)

Si querés que todos los voluntarios carguen entregas desde distintos celulares viendo siempre los mismos datos en vivo:

1. Creá una cuenta gratuita en **[supabase.com](https://supabase.com)** y creá un nuevo proyecto.
2. En **Authentication → Providers → Email**, desactivá *"Confirm email"* para que los voluntarios puedan crear su usuario y entrar en el acto.
3. Abrí **SQL Editor**, pegá el contenido de **`supabase-schema.sql`** y presioná **Run**.
4. En **Project Settings → API**, copiá:
   - **Project URL**
   - **Anon / Publishable Key**
5. Podés pegarlos de dos formas:
   - Dentro del archivo **`config.js`** antes de subir la carpeta a Netlify (así ya queda conectada automáticamente para todos), **o**
   - Desde la pestaña **"Nube y App"** dentro de la aplicación y usando el botón **"Copiar enlace configurado"**.
