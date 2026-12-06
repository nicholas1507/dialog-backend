const { Op } = require("sequelize");
const ProjectService = require("../service/projectService");

const createCtx = () => {
  const t = { lock: { UPDATE: "UPDATE" } };
  const sequelize = { transaction: jest.fn((fn) => fn(t)) };
  const Project = { findByPk: jest.fn() };
  const ProjectCandidate = {
    findByPk: jest.fn(),
    update: jest.fn().mockResolvedValue([1]),
  };
  const Payment = {};
  const service = new ProjectService({ sequelize, Project, ProjectCandidate, Payment });
  return { service, t, Project, ProjectCandidate };
};

const makeProject = (overrides = {}) => ({
  id: 1,
  clientId: 5,
  status: "OPEN",
  durationDays: 7,
  translatorId: null,
  save: jest.fn().mockResolvedValue(true),
  ...overrides,
});

const makeCandidate = (overrides = {}) => ({
  id: 10,
  projectId: 1,
  translatorId: 3,
  type: "APPLICATION",
  status: "PENDING",
  save: jest.fn().mockResolvedValue(true),
  ...overrides,
});

describe("approveCandidate", () => {
  const payload = { clientId: 5, projectId: 1, candidateId: 10 };

  test("fails when project status is not OPEN", async () => {
    const { service, Project } = createCtx();
    Project.findByPk.mockResolvedValue(makeProject({ status: "IN_PROGRESS" }));

    await expect(service.approveCandidate(payload)).rejects.toThrow("Project is not open!");
  });

  test("fails when caller is not project owner", async () => {
    const { service, Project } = createCtx();
    Project.findByPk.mockResolvedValue(makeProject({ clientId: 99 }));

    await expect(service.approveCandidate(payload)).rejects.toThrow("Unauthorized");
  });

  test("confirms candidate, declines other applications, and starts project", async () => {
    const { service, t, Project, ProjectCandidate } = createCtx();
    const project = makeProject();
    const candidate = makeCandidate();
    Project.findByPk.mockResolvedValue(project);
    ProjectCandidate.findByPk.mockResolvedValue(candidate);

    await service.approveCandidate(payload);

    expect(ProjectCandidate.update).toHaveBeenCalledWith(
      { status: "DECLINED" },
      {
        where: { projectId: 1, id: { [Op.ne]: 10 }, status: "PENDING", type: "APPLICATION" },
        transaction: t,
      }
    );
    expect(candidate.status).toBe("CONFIRMED");
    expect(project.status).toBe("IN_PROGRESS");
    expect(project.translatorId).toBe(3);
  });
});

describe("cancelProject", () => {
  test("fails when caller is not project owner", async () => {
    const { service, Project } = createCtx();
    Project.findByPk.mockResolvedValue(makeProject({ clientId: 99, status: "OPEN" }));

    await expect(service.cancelProject(1, 5)).rejects.toThrow(
      "Project can only be cancelled by the owner of the project!"
    );
  });

  test("cancels project when status is OPEN", async () => {
    const { service, Project } = createCtx();
    const project = makeProject({ clientId: 5, status: "OPEN" });
    Project.findByPk.mockResolvedValue(project);

    const res = await service.cancelProject(1, 5);

    expect(project.status).toBe("CANCELLED");
    expect(project.save).toHaveBeenCalled();
    expect(res).toEqual({ message: "Project has been successfully cancelled!" });
  });
});