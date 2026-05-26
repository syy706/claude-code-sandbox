FROM node:20-slim

# Install common dev tools
RUN apt-get update && apt-get install -y \
    git \
    curl \
    python3 \
    python3-pip \
    && rm -rf /var/lib/apt/lists/*

# Install Claude Code CLI globally
RUN npm install -g @anthropic-ai/claude-code

# Create sandbox user
RUN useradd -m -s /bin/bash sandbox

# Create workspace
RUN mkdir -p /home/sandbox/workspace && chown -R sandbox:sandbox /home/sandbox

USER sandbox
WORKDIR /home/sandbox/workspace

CMD ["claude", "--dangerously-skip-permissions"]
