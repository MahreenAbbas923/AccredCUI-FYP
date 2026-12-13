import { getDashboard } from "../services/dashboard.service.js";
import { getProfile, updateProfile } from "../services/profile.service.js";
import { listDirectoryUsers } from "../services/user-directory.service.js";
import { getRequestMeta } from "../utils/request-meta.js";
import { validateProfileUpdate } from "../validators/profile.validators.js";

export async function getMyDashboard(request, response) {
  response.json(await getDashboard(request.auth));
}

export async function getMyProfile(request, response) {
  response.json(getProfile(request.auth));
}

export async function updateMyProfile(request, response) {
  response.json(await updateProfile(request.auth, validateProfileUpdate(request.body), getRequestMeta(request)));
}

export async function listUsers(request, response) {
  response.json(await listDirectoryUsers(request.auth, request.query));
}
