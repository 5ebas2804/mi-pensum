# Genera los íconos de la app (PWA) en icons/. Uso: python tools/iconos.py
# Dibujo propio: fondo azul con una cuadrícula 2×2 de casillas (como la pestaña Pénsum),
# una en verde = "materia vista". Se dibuja a 4× y se reduce para que los bordes salgan suaves.

from pathlib import Path
from PIL import Image, ImageDraw

AZUL = (30, 58, 95)        # --marca
BLANCO = (255, 255, 255)
VERDE = (74, 222, 128)     # --vista (modo oscuro), se ve bien sobre azul
SALIDA = Path(__file__).resolve().parent.parent / "icons"


def dibujar(tam, zona_segura=1.0, redondeado=True):
    """zona_segura: fracción del ícono donde va el dibujo (los maskable recortan los bordes)."""
    f = 4
    T = tam * f
    img = Image.new("RGB", (T, T), AZUL) if not redondeado else Image.new("RGBA", (T, T), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if redondeado:
        d.rounded_rectangle([0, 0, T - 1, T - 1], radius=int(T * 0.22), fill=AZUL)

    lado = T * 0.56 * zona_segura          # tamaño de la cuadrícula
    hueco = lado * 0.12
    casilla = (lado - hueco) / 2
    x0 = (T - lado) / 2
    y0 = (T - lado) / 2
    r = casilla * 0.18
    for fila in range(2):
        for col in range(2):
            x = x0 + col * (casilla + hueco)
            y = y0 + fila * (casilla + hueco)
            color = VERDE if (fila, col) == (0, 0) else BLANCO
            d.rounded_rectangle([x, y, x + casilla, y + casilla], radius=r, fill=color)
    return img.resize((tam, tam), Image.LANCZOS)


def main():
    SALIDA.mkdir(exist_ok=True)
    dibujar(192).save(SALIDA / "icon-192.png")
    dibujar(512).save(SALIDA / "icon-512.png")
    # Maskable: fondo completo (el sistema le pone su propia forma) y dibujo dentro del 80 % central
    dibujar(512, zona_segura=0.8, redondeado=False).save(SALIDA / "icon-maskable-512.png")
    # iPhone: sin transparencia (iOS pone fondo negro en lo transparente) y él mismo redondea
    dibujar(180, redondeado=False).save(SALIDA / "apple-touch-icon.png")
    print("Íconos generados en", SALIDA)


if __name__ == "__main__":
    main()
