import { crearConductorSchema, editarConductorSchema, filtrosConductorSchema, ConductorService, CargueService, cargueSchema } from '@poseidon/core';
import { body, ok, rutasMaestro } from '../api/shared/controller.js';
import type { Route, RouteContext } from '../api/shared/handler.js';

const servicio = ({ repos }: RouteContext) => new ConductorService(repos);

export const routes: Route[] = [
  ...rutasMaestro('/v1/conductores', servicio, {
    crear: crearConductorSchema,
    editar: editarConductorSchema,
    filtros: filtrosConductorSchema,
  }),
  {
    method: 'POST',
    path: '/v1/conductores/cargue',
    rol: 'despachador',
    idempotent: true,
    handle: async (c) => ok(await new CargueService(c.repos).conductores(body(c, cargueSchema))),
  },
];
