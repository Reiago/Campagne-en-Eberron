"""Convertit un PDF de BD en pages WebP légères pour le lecteur bd.html.

Usage :
    python outils/bd_convertir.py "bd-comics/01-La Marque Noire.pdf" 01-la-marque-noire
    python outils/bd_convertir.py "bd-comics/01-La Marque Noire.pdf" 01-la-marque-noire --couverture "bd-comics/couverture.jpeg"

Avec --couverture, l'image fournie devient la première page (p01), avant les planches du PDF.

Produit dans bd/<slug>/ :
    p01.webp ... pNN.webp  (1080 px de large, qualité 82)
    couverture.webp        (vignette 360 px de large de la première page, pour l'accueil)
    <slug>.pdf             (PDF compressé reconstruit à partir des pages, pour le téléchargement)

Ensuite, ajouter (ou mettre à jour) l'album dans bd/albums.js avec les valeurs affichées.

Dépendances : pymupdf, Pillow.
"""

import argparse
import glob
import io
import os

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
    parser = argparse.ArgumentParser(description="Convertit un PDF de BD pour le lecteur bd.html.")
    parser.add_argument("source", help="PDF de la BD")
    parser.add_argument("slug", help="nom du dossier dans bd/ (ex. 01-la-marque-noire)")
    parser.add_argument("--couverture", help="image à placer en première page")
    args = parser.parse_args()

    racine = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    sortie = os.path.join(racine, "bd", args.slug)
    os.makedirs(sortie, exist_ok=True)
    for ancienne in glob.glob(os.path.join(sortie, "p*.webp")):
        os.remove(ancienne)

    doc = pymupdf.open(args.source)
    largeur_pdf = doc[0].rect.width

    # (fonction qui charge l'image, largeur de la page dans le PDF)
    pages = []
    if args.couverture:
        pages.append(lambda: Image.open(args.couverture).convert("RGB"))
    pages += [lambda i=i: rendre_page(doc, i) for i in range(doc.page_count)]

    pdf = pymupdf.open()
    total = 0
    tailles = []

    for numero, charger in enumerate(pages, start=1):
        image = redimensionner(charger(), LARGEUR)
        chemin = os.path.join(sortie, f"p{numero:02d}.webp")
        image.save(chemin, "WEBP", quality=QUALITE, method=6)
        total += os.path.getsize(chemin)

        tailles.append(image.size)
        if numero == 1:
            redimensionner(image, LARGEUR_COUVERTURE).save(
                os.path.join(sortie, "couverture.webp"), "WEBP", quality=80, method=6
            )

        # Page du PDF compressé : JPEG, même largeur que les pages d'origine, hauteur selon l'image
        tampon = io.BytesIO()
        image.save(tampon, "JPEG", quality=80, optimize=True)
        page = pdf.new_page(width=largeur_pdf, height=largeur_pdf * image.height / image.width)
        page.insert_image(page.rect, stream=tampon.getvalue())

    chemin_pdf = os.path.join(sortie, f"{args.slug}.pdf")
    pdf.save(chemin_pdf, garbage=4, deflate=True)

    print(f"{len(pages)} pages -> {sortie}")
    print(f"  WebP : {total / 1e6:.1f} Mo")
    print(f"  PDF  : {os.path.getsize(chemin_pdf) / 1e6:.1f} Mo")
    print(f"Dans bd/albums.js : pages: {len(pages)}", end="")
    if len(tailles) > 1 and tailles[0] != tailles[1]:
        # Couverture d'un autre format que les planches : le lecteur doit le savoir
        print(f", couverture: {{ largeur: {tailles[0][0]}, hauteur: {tailles[0][1]} }}", end="")
    print()


if __name__ == "__main__":
    main()
