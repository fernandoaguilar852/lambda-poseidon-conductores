import { crearConductorSchema, editarConductorSchema, filtrosConductorSchema, ConductorService } from '@poseidon/core';
import { rutasMaestro } from '../api/shared/controller.js';
import type { Route, RouteContext } from '../api/shared/handler.js';

const servicio = ({ repos }: RouteContext) => new ConductorService(repos);

export const routes: Route[] = [
  ...rutasMaestro('/v1/conductores', servicio, {
    crear: crearConductorSchema,
    editar: editarConductorSchema,
    filtros: filtrosConductorSchema,
  }),
];
