import type { Cliente, Finca } from "../types";

/**
 * Reconciles many-to-many relationships between Clientes and Fincas without
 * resurrecting unlinked assignments or stripping existing co-owners.
 *
 * Canonical source of truth:
 * - Each `Cliente.fincasIds` array lists the fincas assigned to that client.
 * - If a client has `fincasIds === undefined` (legacy record never migrated),
 *   fincas with `finca.clienteId === client.id` or `finca.clientesIds.includes(client.id)`
 *   are seeded once. Once `fincasIds` is an array (including `[]`), it is authoritative.
 * - A finca can belong to MULTIPLE clients simultaneously (`clientesIds`, `clientesNombres`).
 */
export function reconcileClientsAndFincas(
  rawClientes: Cliente[],
  rawFincas: Finca[]
): {
  reconciledClientes: Cliente[];
  reconciledFincas: Finca[];
} {
  const safeClientes = Array.isArray(rawClientes) ? rawClientes : [];
  const safeFincas = Array.isArray(rawFincas) ? rawFincas : [];

  const validFincaIds = new Set(safeFincas.map((f) => f.id));

  // 1. Build authoritative map: clientId -> Set of assigned finca IDs
  const clientFincasMap = new Map<string, Set<string>>();
  safeClientes.forEach((c) => {
    if (Array.isArray(c.fincasIds)) {
      // Explicit array is authoritative (preserve removals!)
      const existingValid =
        safeFincas.length > 0
          ? c.fincasIds.filter((fid) => validFincaIds.has(fid))
          : c.fincasIds;
      clientFincasMap.set(c.id, new Set(existingValid));
    } else {
      // Legacy fallback only when fincasIds was never initialized
      const seeded = new Set<string>();
      safeFincas.forEach((f) => {
        if (
          f.clienteId === c.id ||
          (Array.isArray(f.clientesIds) && f.clientesIds.includes(c.id))
        ) {
          seeded.add(f.id);
        }
      });
      clientFincasMap.set(c.id, seeded);
    }
  });

  // 2. Produce reconciled clientes
  const reconciledClientes: Cliente[] = safeClientes.map((c) => ({
    ...c,
    fincasIds: Array.from(clientFincasMap.get(c.id) || [])
  }));

  const clientMap = new Map<string, Cliente>(
    reconciledClientes.map((c) => [c.id, c])
  );

  // 3. Produce reconciled fincas with full multi-client metadata
  const reconciledFincas: Finca[] = safeFincas.map((f) => {
    const ownerClients: Cliente[] = [];

    if (reconciledClientes.length > 0) {
      for (const c of reconciledClientes) {
        if (clientFincasMap.get(c.id)?.has(f.id)) {
          ownerClients.push(c);
        }
      }
    } else {
      // If clientes haven't loaded yet, preserve existing finca fields cleanly
      return {
        ...f,
        clientesIds: Array.isArray(f.clientesIds)
          ? f.clientesIds
          : f.clienteId
          ? [f.clienteId]
          : [],
        clientesNombres: Array.isArray(f.clientesNombres)
          ? f.clientesNombres
          : f.clienteNombre && f.clienteNombre !== "Sin cliente"
          ? [f.clienteNombre]
          : []
      };
    }

    if (ownerClients.length > 0) {
      const preferredPrimary =
        ownerClients.find((c) => c.id === f.clienteId) || ownerClients[0];
      return {
        ...f,
        clientesIds: ownerClients.map((c) => c.id),
        clientesNombres: ownerClients.map((c) => c.nombre),
        clienteId: preferredPrimary.id,
        clienteNombre: ownerClients.map((c) => c.nombre).join(", ")
      };
    }

    // No client lists this finca in fincasIds -> explicitly unassigned
    const fallbackClient =
      f.clienteId && !Array.isArray(clientMap.get(f.clienteId)?.fincasIds)
        ? clientMap.get(f.clienteId)
        : undefined;

    if (fallbackClient) {
      return {
        ...f,
        clientesIds: [fallbackClient.id],
        clientesNombres: [fallbackClient.nombre],
        clienteId: fallbackClient.id,
        clienteNombre: fallbackClient.nombre
      };
    }

    return {
      ...f,
      clientesIds: [],
      clientesNombres: [],
      clienteId: "",
      clienteNombre: "Sin cliente"
    };
  });

  return { reconciledClientes, reconciledFincas };
}
