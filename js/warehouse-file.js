export function setupWarehouseFileHandlers({
  getWarehouse,
  applyWarehouse,
  shelfBounds,
  productFitsFloor,
  shelvesOverlap,
  shelfOverlapsArea,
  wallClearance
}) {
  const fileInput = document.getElementById('warehouseFileInput');

  document.getElementById('exportWarehouse').addEventListener('click', () => {
    const requestedName = window.prompt('¿Qué nombre quieres ponerle al archivo?', 'mi-bodega');
    if (requestedName === null) return;

    const baseName = requestedName.trim().replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-').replace(/\.json$/i, '').trim();
    const fileName = `${baseName || 'mi-bodega'}.json`;
    const warehouse = getWarehouse();
    const file = new Blob([JSON.stringify({
      version: 3,
      dimensions: { length: warehouse.length, width: warehouse.width, wallHeight: warehouse.wallHeight },
      removedFloorAreas: warehouse.removedFloorAreas.map(area => ({ ...area })),
      shelves: warehouse.shelves.map(shelf => ({
        id: shelf.id,
        name: shelf.name,
        identifier: shelf.identifier,
        length: shelf.length,
        width: shelf.width,
        height: shelf.height,
        levels: shelf.levels,
        levelPositions: Array.isArray(shelf.levelPositions) ? [...shelf.levelPositions] : null,
        x: shelf.x,
        z: shelf.z,
        rotation: shelf.rotation,
        locked: Boolean(shelf.locked),
        products: shelf.products
          ? Object.fromEntries(Object.entries(shelf.products).map(([level, items]) => [level, items.map(product => ({ ...product }))]))
          : {}
      })),
      person: warehouse.person ? { x: warehouse.person.x, z: warehouse.person.z } : null
    }, null, 2)], { type: 'application/json' });

    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  document.getElementById('importWarehouse').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;

    try {
      const data = JSON.parse(await file.text());
      const dimensions = data?.dimensions;
      const validNumber = value => Number.isFinite(value);
      if (!dimensions || !validNumber(dimensions.length) || dimensions.length < 1 || dimensions.length > 100
        || !validNumber(dimensions.width) || dimensions.width < 1 || dimensions.width > 100
        || !validNumber(dimensions.wallHeight) || dimensions.wallHeight < 1 || dimensions.wallHeight > 30
        || !Array.isArray(data.shelves)) {
        throw new Error('El archivo no contiene dimensiones o repisas válidas.');
      }

      const importedAreas = data.removedFloorAreas === undefined ? [] : data.removedFloorAreas;
      if (!Array.isArray(importedAreas) || importedAreas.some(area => !area
        || !validNumber(area.x1) || !validNumber(area.x2) || !validNumber(area.z1) || !validNumber(area.z2)
        || area.x1 < 0 || area.x2 > dimensions.length || area.x1 >= area.x2
        || area.z1 < 0 || area.z2 > dimensions.width || area.z1 >= area.z2)) {
        throw new Error('Las áreas de suelo eliminadas no tienen un formato válido.');
      }

      const importedShelves = data.shelves.map(item => {
        if (!item || !Number.isInteger(item.id) || item.id < 1
          || typeof item.name !== 'string' || typeof item.identifier !== 'string'
          || !validNumber(item.length) || item.length < 0.5 || item.length > 100
          || !validNumber(item.width) || item.width < 0.5 || item.width > 100
          || !validNumber(item.height) || item.height < 0.5 || item.height > 30
          || !Number.isInteger(item.levels) || item.levels < 1 || item.levels > 20
          || !validNumber(item.x) || !validNumber(item.z) || !validNumber(item.rotation)) {
          throw new Error('Una o más repisas contienen datos no válidos.');
        }
        const shelf = {
          id: item.id,
          name: item.name,
          identifier: item.identifier,
          length: item.length,
          width: item.width,
          height: item.height,
          levels: item.levels,
          x: item.x,
          z: item.z,
          rotation: ((item.rotation % 360) + 360) % 360,
          locked: Boolean(item.locked)
        };
        if (item.levelPositions !== null && item.levelPositions !== undefined) {
          if (!Array.isArray(item.levelPositions) || item.levelPositions.length !== shelf.levels
            || item.levelPositions.some((position, index, positions) => !validNumber(position) || position < 0 || position > 1
              || (index > 0 && position <= positions[index - 1]))) {
            throw new Error('Las posiciones de los pisos de una repisa no son válidas.');
          }
          shelf.levelPositions = [...item.levelPositions];
        }
        shelf.products = {};
        if (item.products !== undefined && (!item.products || typeof item.products !== 'object' || Array.isArray(item.products))) {
          throw new Error('Los productos de una repisa no tienen un formato válido.');
        }
        Object.entries(item.products || {}).forEach(([levelKey, products]) => {
          const level = Number(levelKey);
          if (!Number.isInteger(level) || level < -1 || level >= shelf.levels || !Array.isArray(products)) {
            throw new Error('Un piso contiene una lista de productos no válida.');
          }
          shelf.products[level] = products.map(product => {
            if (!product || !Number.isInteger(product.id) || product.id < 1
              || typeof product.code !== 'string' || !product.code.trim()
              || typeof product.name !== 'string' || typeof product.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(product.color)
              || !validNumber(product.length) || product.length < 0.05
              || !validNumber(product.width) || product.width < 0.05
              || !validNumber(product.height) || product.height < 0.05
              || !validNumber(product.x) || !validNumber(product.z)) {
              throw new Error('Un producto contiene datos no válidos.');
            }
            const parsedProduct = {
              ...product,
              code: product.code.trim(),
              name: product.name.trim() || product.code.trim(),
              showLabel: Boolean(product.showLabel)
            };
            if (!productFitsFloor(parsedProduct, shelf)) throw new Error('Un producto no cabe en el piso de su repisa.');
            return parsedProduct;
          });
        });
        return shelf;
      });

      if (new Set(importedShelves.map(shelf => shelf.id)).size !== importedShelves.length) {
        throw new Error('El archivo contiene identificadores de repisa duplicados.');
      }
      const importedProducts = importedShelves.flatMap(shelf => Object.values(shelf.products).flat());
      if (new Set(importedProducts.map(product => product.id)).size !== importedProducts.length) {
        throw new Error('El archivo contiene identificadores de producto duplicados.');
      }
      const productCodes = importedProducts.map(product => product.code.trim().toLocaleLowerCase());
      if (new Set(productCodes).size !== productCodes.length) {
        throw new Error('El archivo contiene códigos de producto duplicados.');
      }

      const fitImportedShelf = shelf => {
        const bounds = shelfBounds(shelf);
        const minX = bounds.halfX + wallClearance;
        const minZ = bounds.halfZ + wallClearance;
        const epsilon = 1e-6;
        if (minX * 2 > dimensions.length + epsilon || minZ * 2 > dimensions.width + epsilon) return false;
        shelf.x = Math.max(minX, Math.min(dimensions.length - minX, shelf.x));
        shelf.z = Math.max(minZ, Math.min(dimensions.width - minZ, shelf.z));
        return true;
      };
      if (importedShelves.some(shelf => !fitImportedShelf(shelf))) {
        throw new Error('Una repisa no cabe dentro de las dimensiones de la bodega del archivo.');
      }
      if (importedShelves.some(shelf => importedAreas.some(area => shelfOverlapsArea(shelf, area)))) {
        throw new Error('Una repisa ocupa un área de suelo eliminada.');
      }
      for (let index = 0; index < importedShelves.length; index++) {
        if (importedShelves.slice(0, index).some(other => shelvesOverlap(importedShelves[index], other))) {
          throw new Error('El archivo contiene repisas superpuestas.');
        }
      }

      let importedPerson = null;
      if (data.person !== null && data.person !== undefined) {
        if (!validNumber(data.person.x) || !validNumber(data.person.z)) {
          throw new Error('La posición de la persona de referencia no es válida.');
        }
        importedPerson = {
          x: Math.max(0.28, Math.min(dimensions.length - 0.28, data.person.x)),
          z: Math.max(0.28, Math.min(dimensions.width - 0.28, data.person.z))
        };
      }

      applyWarehouse({
        dimensions,
        removedFloorAreas: importedAreas.map(area => ({ ...area })),
        shelves: importedShelves,
        person: importedPerson,
        nextShelfId: importedShelves.reduce((highest, shelf) => Math.max(highest, shelf.id), 0) + 1,
        nextProductId: importedProducts.reduce((highest, product) => Math.max(highest, product.id), 0) + 1
      });
    } catch (error) {
      window.alert(`No se pudo cargar la bodega: ${error.message}`);
    } finally {
      fileInput.value = '';
    }
  });
}
