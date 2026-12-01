# ☕ Cafeteria Swipe

Encontre cafeterias perto de você e deslize os cards estilo Tinder. As favoritas ficam salvas no navegador (`localStorage`), sem banco de dados e **sem chave de API**.

## Como funciona

1. O navegador pede sua localização (Geolocation API).
2. A **Overpass API** (dados do OpenStreetMap) busca cafeterias (`amenity=cafe`) em um raio de 2 km.
3. Cada resultado (nome, endereço, distância, horário quando existe) vira um card.
4. Com o **Hammer.js**, deslize para a direita para favoritar e para a esquerda para pular. Os botões ✕ e ♥ fazem o mesmo.
5. As favoritas ficam no `localStorage` e podem ser vistas ou removidas no painel **Favoritas**.

## Stack

- JavaScript puro (sem build)
- OpenStreetMap / Overpass API (gratuito, sem cadastro)
- Hammer.js (gestos de arrastar)
- localStorage

## Rodando localmente

A geolocalização só funciona em `localhost` ou HTTPS, então não abra o `index.html` direto no arquivo.

```bash
python -m http.server 5500
# ou
npx serve
```

Acesse `http://localhost:5500` e permita a localização.

## Estrutura

```
├── index.html
├── style.css
├── app.js
└── README.md
```

## Limitações conhecidas

- Os dados são colaborativos: algumas cafeterias não têm endereço, horário ou nem aparecem. Só entram as que têm nome.
- O OpenStreetMap não fornece fotos, então os cards usam um ícone ☕.
- A Overpass API pública tem limite de uso e pode ficar lenta em horários de pico.

## Ideias para evoluir

- Mapa com Leaflet mostrando as favoritas
- Filtro de raio (500 m, 1 km, 2 km)
- Desfazer o último swipe
- Instalar como PWA
- Foto da cafeteria via Wikimedia Commons, quando houver
