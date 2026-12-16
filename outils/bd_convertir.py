"""Convertit un PDF de BD en pages WebP légères pour le lecteur bd.html.

Usage :
    python outils/bd_convertir.py "bd-comics/01-La Marque Noire.pdf" 01-la-marque-noire

Produit dans bd/<slug>/ :
    p01.webp ... pNN.webp  (1080 px de large, qualité 82)
    couverture.webp        (vignette 360 px de large, pour l'accueil)
    <slug>.pdf             (PDF compressé reconstruit à partir des pages, pour le téléchargement)

Ensuite, ajouter (ou mettre à jour) l'album dans bd/albums.js avec le nombre de pages affiché.

Dépendances : pymupdf, Pillow.
"""

import io
import os
import sys

import pymupdf
from PIL import Image

LARGEUR = 1080
LARGEUR_COUVERTURE = 360
QUALITE = 82


def rendre_page(doc, index):
    """Renvoie l'image de la page : l'image intégrée si la page n'en contient qu'une, sinon un rendu."""
    page = doc[index]
    images = page.get_images(full=True)
    if len(images) == 1:
        data = doc.extract_image(images[0][0])["image"]
        return Image.open(io.BytesIO(data)).convert("RGB")
    zoom = LARGEUR / page.rect.width
    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom))
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


def redimensionner(image, largeur):
    if image.width <= largeur:
        return image
    hauteur = round(image.height * largeur / image.width)
    return image.resize((largeur, hauteur), Image.LANCZOS)


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)

    source, slug = sys.argv[1], sys.argv[2]
    racine = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    sortie = os.path.join(racine, "bd", slug)
    os.makedirs(sortie, exist_ok=True)

    doc = pymupdf.open(source)
    pdf = pymupdf.open()
    total = 0

    for i in range(doc.page_count):
        image = redimensionner(rendre_page(doc, i), LARGEUR)
        chemin = os.path.join(sortie, f"p{i + 1:02d}.webp")
        image.save(chemin, "WEBP", quality=QUALITE, method=6)
        total += os.path.getsize(chemin)

        if i == 0:
            redimensionner(image, LARGEUR_COUVERTURE).save(
                os.path.join(sortie, "couverture.webp"), "WEBP", quality=80, method=6
            )

        # Page du PDF compressé : JPEG, même format que la page d'origine
        tampon = io.BytesIO()
        image.save(tampon, "JPEG", quality=80, optimize=True)
        rect = doc[i].rect
        page = pdf.new_page(width=rect.width, height=rect.height)
        page.insert_image(page.rect, stream=tampon.getvalue())

    chemin_pdf = os.path.join(sortie, f"{slug}.pdf")
    pdf.save(chemin_pdf, garbage=4, deflate=True)

    print(f"{doc.page_count} pages -> {sortie}")
    print(f"  WebP : {total / 1e6:.1f} Mo")
    print(f"  PDF  : {os.path.getsize(chemin_pdf) / 1e6:.1f} Mo")


if __name__ == "__main__":
    main()
