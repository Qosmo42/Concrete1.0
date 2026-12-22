import { IUser } from '../models/User';
import { IWorkspace } from '../models/Workspace';
import { IProject } from '../models/Project';
import { ITask } from '../models/Task';
import { Role } from '../utils/roles';

declare global {
  namespace Express {
    interface Request {
      user?: IUser;
      workspace?: IWorkspace;
      memberRole?: Role;
      project?: IProject;
      task?: ITask;
    }
  }
}

export {};