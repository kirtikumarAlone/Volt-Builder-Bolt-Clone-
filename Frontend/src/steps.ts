import { Step, StepType } from './types';

export function parseXml(response: string): Step[] {
  const steps: Step[] = [];
  let stepId = 1;

  // Match ALL boltArtifact blocks (not just the first one)
  const artifactRegex = /<boltArtifact[^>]*title="([^"]*)"[^>]*>([\s\S]*?)<\/boltArtifact>/g;

  let artifactMatch;
  while ((artifactMatch = artifactRegex.exec(response)) !== null) {
    const [, artifactTitle, xmlContent] = artifactMatch;

    // Add a folder step for each artifact
    steps.push({
      id: stepId++,
      title: artifactTitle,
      description: '',
      type: StepType.CreateFolder,
      status: 'pending'
    });

    // Loop through all boltActions inside this artifact
    const actionRegex = /<boltAction\s+type="([^"]*)"(?:\s+filePath="([^"]*)")?>([\s\S]*?)<\/boltAction>/g;

    let actionMatch;
    while ((actionMatch = actionRegex.exec(xmlContent)) !== null) {
      const [, type, filePath, content] = actionMatch;

      if (type === 'file') {
        steps.push({
          id: stepId++,
          title: `Create ${filePath || 'file'}`,
          description: '',
          type: StepType.CreateFile,
          status: 'pending',
          code: content.trim(),
          path: filePath
        });
      } else if (type === 'shell') {
        steps.push({
          id: stepId++,
          title: 'Run command',
          description: '',
          type: StepType.RunScript,
          status: 'pending',
          code: content.trim()
        });
      }
    }
  }

  return steps;
}