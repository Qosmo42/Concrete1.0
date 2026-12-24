import { useParams } from 'react-router-dom'
import ProjectBody from '@/components/project/ProjectBody'
import ProjectHero from '@/components/project/ProjectHero'
import { findProject } from '@/constants/projects'
import NotFound from '@/pages/NotFound'

function ProjectDetail() {
  const { slug } = useParams()
  const project = findProject(slug)

  if (!project) return <NotFound />

  return (
    <>
      <ProjectHero project={project} />
      <ProjectBody project={project} />
    </>
  )
}

export default ProjectDetail
