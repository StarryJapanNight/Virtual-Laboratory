# Virtual Laboratory (3D E&M Web Simulation)

Interactive 3D WebGL physics simulation visualizing electric ($\vec{E}$), magnetic ($\vec{B}$), and electric potential ($V$) fields across 8 classroom E&M configurations. Zero build steps and zero external dependencies — ready to serve directly from **GitHub Pages**.

## Source Shapes & Features
1. **Straight Wire** — Concentric circular $\vec{B}$-field streamtubes/arrows (Right-Hand Rule) and optional radial $\vec{E}$-field + cylindrical equipotentials.
2. **Loop** — Single circular current loop with Biot-Savart $\vec{B}$ field.
3. **Solenoid** — 10-turn helical coil with uniform core $\vec{B}$ field.
4. **Toroid** — 32-turn closed donut winding confining $\vec{B}$ inside the core.
5. **Bar Magnet** — North/South permanent dipole with interactive **Drop Charged Particle (`+q` / `−q`)** in 3D, RK4 Lorentz force ($\vec{F} = q(\vec{E} + \vec{v} \times \vec{B})$), and toggleable uniform $\vec{E}$-field.
6. **Concentric Spheres** — 1 to 3 thick conducting shells (`[r_in, r_out]`) with induced inner/outer surface charges, **3D Shells** & **2D Cross-Section** views, and an expandable $E(r)$ & $V(r)$ Gauss's Law graph.
7. **Single Charge** — Moving `+`/`−` charge with speed slider (`v`), 3D Right-Hand Rule (`F, V, B`) widget, radial $\vec{E}$, circular $\vec{B}$, and spherical equipotentials.
8. **Two Static Charges** — `+ / −` dipole, `+ / +`, and `− / −` configurations with electric streamtubes and blue-to-red equipotential surfaces.

## Run Locally

```bash
cd wire-em-web
python3 -m http.server 8123
```
Open `http://localhost:8123` in your browser.

## Publish on GitHub Pages

1. Create a new public repository on GitHub (e.g. `wire-em-web` or `<username>.github.io`).
2. Push this folder (or upload `index.html`, `styles.css`, `.nojekyll`, and `js/` directly via GitHub's web uploader):
   ```bash
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
3. In your GitHub repository go to **Settings → Pages**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` and folder `/ (root)` → click **Save**.
4. Your site will go live in ~1–2 minutes at `https://<your-username>.github.io/<your-repo>/`.
5. *(Optional custom domain, e.g. `visual-labs.org`)*: Add your domain under **Settings → Pages → Custom domain**, enable **Enforce HTTPS**, and point your registrar's `A` / `CNAME` records to GitHub Pages.
