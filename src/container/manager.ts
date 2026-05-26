import Docker from "dockerode";

export interface ContainerConfig {
  image: string;
  cpuLimit: number;
  memoryLimit: string;
  networkEnabled: boolean;
}

export class ContainerManager {
  private docker: Docker;
  private config: ContainerConfig;

  constructor(config: ContainerConfig) {
    this.docker = new Docker({ socketPath: "/var/run/docker.sock" });
    this.config = config;
  }

  async create(sessionId: string, envVars: string): Promise<string> {
    const memoryBytes = this.parseMemory(this.config.memoryLimit);

    const container = await this.docker.createContainer({
      Image: this.config.image,
      Env: [
        envVars,
        `SESSION_ID=${sessionId}`,
      ],
      HostConfig: {
        Memory: memoryBytes,
        NanoCpus: this.config.cpuLimit * 1e9,
        NetworkMode: this.config.networkEnabled ? "bridge" : "none",
        SecurityOpt: ["no-new-privileges"],
      },
      AttachStdin: false,
      AttachStdout: true,
      AttachStderr: true,
      Tty: false,
    });

    return container.id;
  }

  async start(containerId: string): Promise<void> {
    const container = this.docker.getContainer(containerId);
    await container.start();
  }

  async destroy(containerId: string): Promise<void> {
    const container = this.docker.getContainer(containerId);
    try {
      const info = await container.inspect();
      if (info.State.Running) {
        await container.stop();
      }
    } catch {
      // container may already be stopped
    }
    await container.remove();
  }

  async getStatus(containerId: string): Promise<"running" | "stopped" | "not_found"> {
    try {
      const container = this.docker.getContainer(containerId);
      const info = await container.inspect();
      return info.State.Running ? "running" : "stopped";
    } catch {
      return "not_found";
    }
  }

  async sendInput(containerId: string, input: string): Promise<void> {
    const container = this.docker.getContainer(containerId);
    const exec = await container.exec({
      Cmd: ["echo", input],
      AttachStdout: true,
      AttachStderr: true,
    });
    await exec.start({});
  }

  getContainer(containerId: string) {
    return this.docker.getContainer(containerId);
  }

  private parseMemory(mem: string): number {
    const match = mem.match(/^(\d+)(m|g)$/i);
    if (!match) return 512 * 1024 * 1024;
    const value = parseInt(match[1], 10);
    const unit = match[2].toLowerCase();
    return unit === "g" ? value * 1024 * 1024 * 1024 : value * 1024 * 1024;
  }
}
